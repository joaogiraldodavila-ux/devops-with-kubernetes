const fs = require("fs");
const path = require("path");
const http = require("http");

const port = process.env.PORT || 3000;
const countFile = process.env.COUNT_FILE || "/usr/src/app/files/pingpong.txt";
let counter = 0;

fs.mkdirSync(path.dirname(countFile), { recursive: true });
fs.writeFileSync(countFile, `${counter}\n`, "utf8");

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/pingpong") {
    const current = counter;
    counter += 1;
    fs.writeFileSync(countFile, `${counter}\n`, "utf8");
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`pong ${current}\n`);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Ping-pong server started in port ${port}`);
});
