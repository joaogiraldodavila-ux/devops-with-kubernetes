const http = require("http");
const crypto = require("crypto");

const port = process.env.PORT || 3000;
const randomString = crypto.randomUUID();

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/") {
    const timestamp = new Date().toISOString();
    const body = `${timestamp}: ${randomString}\n`;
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
