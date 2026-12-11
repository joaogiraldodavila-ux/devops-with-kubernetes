const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const filePath = process.env.LOG_FILE || "/usr/src/app/files/log.txt";
const randomString = crypto.randomUUID();

fs.mkdirSync(path.dirname(filePath), { recursive: true });

const writeLog = () => {
  const timestamp = new Date().toISOString();
  const line = `${timestamp}: ${randomString}\n`;
  fs.appendFileSync(filePath, line, "utf8");
};

writeLog();
setInterval(writeLog, 5000);
