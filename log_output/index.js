const http = require("http");
const crypto = require("crypto");

const port = process.env.PORT || 3000;
const pingpongUrl = process.env.PINGPONG_URL || "http://pingpong-svc:80/pings";
const greeterUrl = process.env.GREETER_URL || "http://greeter-svc.ejercicios.svc.cluster.local:8080/";
const randomString = crypto.randomUUID();

function fetchPingCount(urlStr) {
  return new Promise((resolve, reject) => {
    const req = http.get(urlStr, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Pingpong status ${res.statusCode}`));
        return;
      }
      let raw = "";
      res.setEncoding("utf-8");
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        const parsed = parseInt(raw.trim(), 10);
        resolve(Number.isNaN(parsed) ? 0 : parsed);
      });
    });
    req.on("error", reject);
  });
}

function fetchGreeting(urlStr) {
  return new Promise((resolve, reject) => {
    const req = http.get(urlStr, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`Greeter status ${res.statusCode}`));
        return;
      }
      let raw = "";
      res.setEncoding("utf-8");
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        resolve(raw.trim());
      });
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    try {
      await fetchPingCount(pingpongUrl);
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("ok");
    } catch (err) {
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Pingpong not ready: " + err.message);
    }
    return;
  }

  if (req.method === "GET" && req.url === "/") {
    const timestamp = new Date().toISOString();
    let pongs = 0;
    try {
      pongs = await fetchPingCount(pingpongUrl);
    } catch (_) {
      pongs = 0;
    }

    let greeting = "unavailable";
    try {
      greeting = await fetchGreeting(greeterUrl);
    } catch (err) {
      greeting = `unavailable (${err.message})`;
    }

    const body = `${timestamp}: ${randomString}.\nPing / Pongs: ${pongs}\ngreetings: ${greeting}\n`;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(body);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Log output server started in port ${port}`);
});
