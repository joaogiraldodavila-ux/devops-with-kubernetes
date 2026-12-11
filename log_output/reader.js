const fs = require("fs");
const http = require("http");

const port = process.env.PORT || 3000;
const filePath = process.env.LOG_FILE || "/usr/src/app/files/log.txt";
const countFile = process.env.COUNT_FILE || "/usr/src/app/files/pingpong.txt";

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/") {
    fs.readFile(filePath, "utf8", (err, logData) => {
      const logsText = err ? "Waiting for log entries...\n" : logData;

      fs.readFile(countFile, "utf8", (countErr, countData) => {
        const pongs = countErr ? "0" : countData.trim() || "0";
        const output = `${logsText}Ping / Pongs: ${pongs}\n`;
        res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(output);
      });
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Log reader server started in port ${port}`);
});
