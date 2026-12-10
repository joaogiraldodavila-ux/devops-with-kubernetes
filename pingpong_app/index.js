const http = require("http");

const port = process.env.PORT || 3000;
let counter = 0;

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/pingpong") {
    const body = `pong ${counter}\n`;
    counter += 1;
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(body);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Ping-pong server started in port ${port}`);
});
