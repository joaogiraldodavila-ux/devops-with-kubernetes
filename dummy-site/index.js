const fs = require("fs");
const https = require("https");

const K8S_HOST = process.env.KUBERNETES_SERVICE_HOST;
const K8S_PORT = process.env.KUBERNETES_SERVICE_PORT || "443";
const TOKEN_PATH = "/var/run/secrets/kubernetes.io/serviceaccount/token";
const CA_PATH = "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt";

const token = fs.existsSync(TOKEN_PATH) ? fs.readFileSync(TOKEN_PATH, "utf8").trim() : "";
const ca = fs.existsSync(CA_PATH) ? fs.readFileSync(CA_PATH) : undefined;

function k8sRequest(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const options = {
      hostname: K8S_HOST,
      port: K8S_PORT,
      path,
      method,
      ca,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(payload
          ? {
              "Content-Type": method === "PATCH" ? "application/strategic-merge-patch+json" : "application/json",
              "Content-Length": Buffer.byteLength(payload),
            }
          : {}),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(data ? JSON.parse(data) : {});
        } else {
          reject(new Error(`${method} ${path} -> ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function fetchHtml(url) {
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
  return await res.text();
}

async function upsertResource(method, createPath, patchPath, manifest) {
  try {
    await k8sRequest("PATCH", patchPath, manifest);
  } catch (err) {
    if (err.message.includes("404")) {
      await k8sRequest("POST", createPath, manifest);
    } else {
      throw err;
    }
  }
}

async function reconcileDummySite(ds) {
  const ns = ds.metadata?.namespace || "default";
  const name = ds.metadata?.name;
  const websiteUrl = ds.spec?.website_url;
  if (!name || !websiteUrl) return;

  console.log(`[DummySite] Procesando ${ns}/${name} -> ${websiteUrl}`);
  const html = await fetchHtml(websiteUrl);

  const cmName = `${name}-html`;
  const cmManifest = {
    apiVersion: "v1",
    kind: "ConfigMap",
    metadata: { name: cmName, namespace: ns },
    data: { "index.html": html },
  };

  await upsertResource(
    "PATCH",
    `/api/v1/namespaces/${ns}/configmaps`,
    `/api/v1/namespaces/${ns}/configmaps/${cmName}`,
    cmManifest
  );

  const appLabel = `dummysite-${name}`;
  const depManifest = {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name: appLabel, namespace: ns },
    spec: {
      replicas: 1,
      selector: { matchLabels: { app: appLabel } },
      template: {
        metadata: { labels: { app: appLabel } },
        spec: {
          containers: [
            {
              name: "web",
              image: "nginx:alpine",
              ports: [{ containerPort: 80 }],
              volumeMounts: [
                {
                  name: "site-html",
                  mountPath: "/usr/share/nginx/html/index.html",
                  subPath: "index.html",
                },
              ],
            },
          ],
          volumes: [
            {
              name: "site-html",
              configMap: { name: cmName },
            },
          ],
        },
      },
    },
  };

  await upsertResource(
    "PATCH",
    `/apis/apps/v1/namespaces/${ns}/deployments`,
    `/apis/apps/v1/namespaces/${ns}/deployments/${appLabel}`,
    depManifest
  );

  const svcManifest = {
    apiVersion: "v1",
    kind: "Service",
    metadata: { name: appLabel, namespace: ns },
    spec: {
      selector: { app: appLabel },
      ports: [{ protocol: "TCP", port: 80, targetPort: 80 }],
    },
  };

  await upsertResource(
    "PATCH",
    `/api/v1/namespaces/${ns}/services`,
    `/api/v1/namespaces/${ns}/services/${appLabel}`,
    svcManifest
  );

  console.log(`[DummySite] Recursos listos para ${ns}/${name} (Service: ${appLabel}:80)`);
}

async function loop() {
  while (true) {
    try {
      const list = await k8sRequest("GET", "/apis/stable.dwk/v1/dummysites");
      for (const item of list.items || []) {
        await reconcileDummySite(item);
      }
    } catch (err) {
      console.error("[Controller Error]:", err.message);
    }
    await new Promise((r) => setTimeout(r, 10000));
  }
}

console.log("DummySite controller iniciado...");
loop();
