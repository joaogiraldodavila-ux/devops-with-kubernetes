const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

const port = Number(requireEnv("PORT"));
if (!Number.isInteger(port) || port <= 0) {
  throw new Error(`Invalid PORT environment variable: ${process.env.PORT}`);
}

const dataDir = requireEnv("DATA_DIR");
const todoBackendUrl = requireEnv("TODO_BACKEND_URL");
const todoBackendPublicUrl = requireEnv("TODO_BACKEND_PUBLIC_URL");
const imageUrl = requireEnv("IMAGE_URL");

const imagePath = path.join(dataDir, "todo-image.jpg");
const timestampPath = path.join(dataDir, "todo-image.timestamp");
const cacheDurationMs = 10 * 60 * 1000;

fs.mkdirSync(dataDir, { recursive: true });

function downloadImage(url, destPath, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https://") ? https : http;
    client
      .get(url, (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          resolve(downloadImage(nextUrl, destPath, redirectsLeft - 1));
          return;
        }

        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Failed to download image. Status: ${res.statusCode}`));
          return;
        }

        const tempPath = `${destPath}.tmp`;
        const fileStream = fs.createWriteStream(tempPath);
        res.pipe(fileStream);

        fileStream.on("finish", () => {
          fileStream.close(() => {
            fs.renameSync(tempPath, destPath);
            resolve();
          });
        });

        fileStream.on("error", (err) => {
          fs.unlink(tempPath, () => reject(err));
        });
      })
      .on("error", reject);
  });
}

async function ensureCachedImage() {
  let lastFetched = 0;
  if (fs.existsSync(timestampPath)) {
    const raw = fs.readFileSync(timestampPath, "utf8").trim();
    const parsed = Number(raw);
    if (!Number.isNaN(parsed) && parsed > 0) {
      lastFetched = parsed;
    }
  }

  const hasImage = fs.existsSync(imagePath) && fs.statSync(imagePath).size > 0;
  const isExpired = Date.now() - lastFetched >= cacheDurationMs;

  if (!hasImage || isExpired) {
    await downloadImage(imageUrl, imagePath);
    fs.writeFileSync(timestampPath, `${Date.now()}\n`, "utf8");
  }
}

function fetchTodosFromBackend(urlStr) {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith("https://") ? https : http;
    client
      .get(urlStr, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`Backend status ${res.statusCode}`));
          return;
        }
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            const parsed = JSON.parse(raw);
            resolve(Array.isArray(parsed.todos) ? parsed.todos : []);
          } catch (err) {
            reject(err);
          }
        });
      })
      .on("error", reject);
  });
}

function escapeJsString(str) {
  return JSON.stringify(String(str));
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPage(todosList) {
  const itemsHtml = todosList
    .map((t) => `<li>${escapeHtml(t)}</li>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Todo App</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; }
    img { max-width: 100%; height: auto; border-radius: 6px; }
    form { margin-bottom: 20px; display: flex; gap: 8px; }
    input { flex: 1; padding: 8px; }
    button { padding: 8px 16px; cursor: pointer; }
    ul { padding-left: 20px; }
    li { margin-bottom: 6px; }
  </style>
</head>
<body>
  <h1>Todo App</h1>
  <img src="/image.jpg" alt="Cached Picsum Image" />
  <form id="todo-form">
    <input
      id="todo-input"
      type="text"
      name="todo"
      maxlength="140"
      placeholder="Enter a new todo (max 140 characters)"
      required
    />
    <button type="submit">Send</button>
  </form>
  <h2>Todos</h2>
  <ul>
    ${itemsHtml}
  </ul>
  <script>
    const backendUrl = ${escapeJsString(todoBackendPublicUrl)};
    const form = document.getElementById("todo-form");
    const input = document.getElementById("todo-input");

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const todoText = input.value.trim();
      if (!todoText) return;

      const response = await fetch(backendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ todo: todoText })
      });

      if (response.ok) {
        input.value = "";
        window.location.reload();
      }
    });

async function markDone(id) {
  const baseUrl = backendUrl.replace(/\/+$/, "");
  const targetUrl = baseUrl.endsWith("/todos") ? `/` : `/todos/`;
  const response = await fetch(targetUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ done: true })
  });
  if (response.ok) {
    window.location.reload();
  }
}
  </script>
  <div id="failure-banner" style="display:none;border:2px solid #b91c1c;background:#fef2f2;color:#7f1d1d;padding:12px;margin:12px 0;border-radius:6px;">
    <strong>System Failure</strong> — The Todo App is currently unhealthy. Please wait for recovery.
  </div>
  <button id="break-app-btn" type="button" onclick="triggerFailure()" style="background:#b91c1c;color:#fff;border:none;padding:8px 14px;border-radius:4px;cursor:pointer;margin-bottom:12px;">Break App</button>
  <script>
    async function triggerFailure() {
      document.getElementById("failure-banner").style.display = "block";
      try {
        await fetch("/break", { method: "POST" });
      } catch (e) {}
    }
  </script>
</body>
</html>`;
}

let isHealthy = true;

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/image.jpg") {
    try {
      await ensureCachedImage();
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store"
      });
      fs.createReadStream(imagePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Error loading image: ${err.message}\n`);
    }
    return;
  }

    const cleanUrl = (req.url || "/").split("?")[0];
    if (req.method === "GET" && cleanUrl === "/healthz") {
      if (!isHealthy) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ status: "unhealthy" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (req.method === "POST" && cleanUrl === "/break") {
      isHealthy = false;
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ status: "unhealthy" }));
      return;
    }

    if (req.method === "GET" && cleanUrl === "/") {
    try {
      await ensureCachedImage();
      const todosList = await fetchTodosFromBackend(todoBackendUrl);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPage(todosList));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Error rendering page: ${err.message}\n`);
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Todo app server started in port ${port}`);
});
// 4.8 gitops test
// 4.9 gitops pruebas test
