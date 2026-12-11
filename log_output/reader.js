const fs = require("fs");
const http = require("http");

const port = process.env.PORT || 3000;
const filePath = process.env.LOG_FILE || "/usr/src/app/files/log.txt";

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/") {
    fs.readFile(filePath, "utf8", (err, data) => {
      if (err) {
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Waiting for log entries...\n");
        return;
      }

      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(data);
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Log reader server started in port ${port}`);
});
