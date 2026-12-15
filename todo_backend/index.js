const http = require("http");
const { Pool } = require("pg");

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

const dbHost = requireEnv("POSTGRES_HOST");
const dbPort = Number(requireEnv("POSTGRES_PORT"));
if (!Number.isInteger(dbPort) || dbPort <= 0) {
  throw new Error(`Invalid POSTGRES_PORT environment variable: ${process.env.POSTGRES_PORT}`);
}

const dbUser = requireEnv("POSTGRES_USER");
const dbPassword = requireEnv("POSTGRES_PASSWORD");
const dbName = requireEnv("POSTGRES_DB");

const pool = new Pool({
  host: dbHost,
  port: dbPort,
  user: dbUser,
  password: dbPassword,
  database: dbName,
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS todos (
      id SERIAL PRIMARY KEY,
      text TEXT NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    ALTER TABLE todos
    ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT FALSE
  `);
}

async function listTodos() {
  const result = await pool.query(
    "SELECT id, text, done, created_at FROM todos ORDER BY id ASC"
  );
  return result.rows;
}

async function createTodo(text) {
  const result = await pool.query(
    "INSERT INTO todos (text, done) VALUES ($1, FALSE) RETURNING id, text, done, created_at",
    [text]
  );
  return result.rows[0];
}

async function updateTodoDone(id, done) {
  const result = await pool.query(
    "UPDATE todos SET done = $1 WHERE id = $2 RETURNING id, text, done, created_at",
    [done, id]
  );
  return result.rows[0] || null;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw.trim()) {
        reject(new Error("Empty request body"));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} -> 204`);
    res.writeHead(204);
    res.end();
    return;
  }

  const path = (req.url || "/").split("?")[0];
  console.log(`[${new Date().toISOString()}] Incoming request: ${req.method} ${path}`);

  try {
    if (req.method === "GET" && (path === "/todos" || path === "/")) {
      const todos = await listTodos();
      console.log(`[${new Date().toISOString()}] GET ${path} -> 200 (count=${todos.length})`);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(todos));
      return;
    }

    if (req.method === "POST" && (path === "/todos" || path === "/")) {
      const body = await readJsonBody(req);
      const todoText = typeof body.text === "string"
        ? body.text.trim()
        : (typeof body.todo === "string" ? body.todo.trim() : "");

      if (!todoText) {
        console.warn(`[${new Date().toISOString()}] Rejected POST ${path} (400): Field 'text' is required`);
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Field 'text' is required" }));
        return;
      }

      if (todoText.length > 140) {
        console.warn(`[${new Date().toISOString()}] Rejected todo (exceeds 140 chars, length=${todoText.length}): "${todoText.slice(0, 60)}..."`);
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Todo text must not exceed 140 characters" }));
        return;
      }

      const created = await createTodo(todoText);
      console.log(`[${new Date().toISOString()}] Created todo id=${created.id} (length=${todoText.length}): "${created.text}"`);
      res.writeHead(201, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(created));
      return;
    }

    const putMatch = path.match(/^\/todos\/(\d+)$/);
    if (req.method === "PUT" && putMatch) {
      const id = Number(putMatch[1]);
      if (!Number.isInteger(id) || id <= 0) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Invalid todo id" }));
        return;
      }

      let doneValue = true;
      try {
        const body = await readJsonBody(req);
        if (typeof body.done === "boolean") {
          doneValue = body.done;
        }
      } catch (err) {
        if (err.message !== "Empty request body") {
          throw err;
        }
      }

      const updated = await updateTodoDone(id, doneValue);
      if (!updated) {
        res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Todo not found" }));
        return;
      }

      console.log(`[${new Date().toISOString()}] Updated todo id=${updated.id} done=${updated.done}`);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(updated));
      return;
    }

    if (req.method === "GET" && path === "/healthz") {
      try {
        await pool.query("SELECT 1");
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ status: "ok" }));
      } catch (dbErr) {
        res.writeHead(503, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ status: "database not ready" }));
      }
      return;
    }

    console.warn(`[${new Date().toISOString()}] ${req.method} ${path} -> 404 Not Found`);
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Not Found" }));
  } catch (err) {
    const status = err.message === "Empty request body" || err.message === "Invalid JSON body" ? 400 : 500;
    console.error(`[${new Date().toISOString()}] Error on ${req.method} ${path} (${status}): ${err.message}`);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err.message }));
  }
});

(async () => {
  try {
    await initDb();
    server.listen(port, "0.0.0.0", () => {
      console.log(`Todo backend started in port ${port}`);
    });
  } catch (err) {
    console.error("Failed to initialize database:", err.message);
    process.exit(1);
  }
})();
