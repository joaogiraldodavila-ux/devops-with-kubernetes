const http = require("http");

const port = process.env.PORT || 3000;
const todos = [
  "Learn Kubernetes basics",
  "Deploy application to cluster",
  "Configure persistent volumes"
];

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && req.url === "/todos") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ todos }));
    return;
  }

  if (req.method === "POST" && req.url === "/todos") {
    try {
      const raw = await readBody(req);
      let text = "";

      if (raw.trim().startsWith("{")) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.todo === "string") {
          text = parsed.todo.trim();
        }
      } else {
        const params = new URLSearchParams(raw);
        text = (params.get("todo") || "").trim();
      }

      if (!text) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Todo text is required" }));
        return;
      }

      if (text.length > 140) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Todo must be at most 140 characters" }));
        return;
      }

      todos.push(text);
      res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ todo: text, todos }));
    } catch (_) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Invalid request body" }));
    }
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Todo backend server started in port ${port}`);
});