const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");

const port = process.env.PORT || 3000;
const dataDir = process.env.DATA_DIR || "/usr/src/app/files";
const imagePath = path.join(dataDir, "todo-image.jpg");
const timestampPath = path.join(dataDir, "todo-image.timestamp");
const cacheDurationMs = 10 * 60 * 1000;

const todos = [];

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
          const nextUrl = new URL(res.headers.location, url).toString();
          res.resume();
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
    await downloadImage("https://picsum.photos/1200", imagePath);
    fs.writeFileSync(timestampPath, `${Date.now()}\n`, "utf8");
  }
}

function renderPage(todosList, cachedAtMs) {
  const remainingSec = cachedAtMs
    ? Math.max(0, Math.ceil((cacheDurationMs - (Date.now() - cachedAtMs)) / 1000))
    : 0;
  const itemsHtml =
    todosList.length === 0
      ? "<li>No todos yet</li>"
      : todosList.map((t) => `<li>${escapeHtml(t)}</li>`).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Todo App</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 16px; }
    img { max-width: 100%; height: auto; border-radius: 6px; display: block; margin-bottom: 16px; }
    form { margin-bottom: 16px; display: flex; gap: 8px; }
    input { flex: 1; padding: 8px; }
    button { padding: 8px 14px; cursor: pointer; }
  </style>
</head>
<body>
  <h1>Todo App</h1>
  <img src="/image.jpg" alt="Cached Picsum image" />
  <p>Cached image expires in ~${remainingSec}s (10 minutes total)</p>
  <form method="POST" action="/todos">
    <input type="text" name="todo" maxlength="140" placeholder="Enter a todo..." required />
    <button type="submit">Create todo</button>
  </form>
  <ul>
    ${itemsHtml}
  </ul>
</body>
</html>`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/image.jpg") {
    try {
      await ensureCachedImage();
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
      });
      fs.createReadStream(imagePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Error loading image: ${err.message}\n`);
    }
    return;
  }

  if (req.method === "GET" && req.url === "/") {
    try {
      await ensureCachedImage();
      const cachedAtMs = fs.existsSync(timestampPath)
        ? Number(fs.readFileSync(timestampPath, "utf8").trim()) || 0
        : 0;
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(renderPage(todos, cachedAtMs));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Error rendering page: ${err.message}\n`);
    }
    return;
  }

  if (req.method === "POST" && req.url === "/todos") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      const params = new URLSearchParams(body);
      const todo = (params.get("todo") || "").trim();
      if (todo && todo.length <= 140) {
        todos.push(todo);
      }
      res.writeHead(302, { Location: "/" });
      res.end();
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Todo server started in port ${port}`);
});
