const http = require("http");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");
const { connect, StringCodec } = require("nats");

const port = Number(process.env.PORT) || 3000;
const natsUrl = process.env.NATS_URL || "nats://nats-svc.proyecto.svc.cluster.local:4222";
const natsSubject = process.env.NATS_SUBJECT || "todos.events";
const sc = StringCodec();

const pool = new Pool({
  host: process.env.POSTGRES_HOST || process.env.DB_HOST || "todo-postgres-svc",
  port: Number(process.env.POSTGRES_PORT || process.env.DB_PORT) || 5432,
  user: process.env.POSTGRES_USER || process.env.DB_USER || "postgres",
  password: process.env.POSTGRES_PASSWORD || process.env.DB_PASSWORD || "postgres",
  database: process.env.POSTGRES_DB || process.env.DB_NAME || "postgres"
});

let natsConn = null;

async function getNats() {
  if (natsConn && !natsConn.isClosed()) {
    return natsConn;
  }
  natsConn = await connect({ servers: natsUrl });
  console.log(`[${new Date().toISOString()}] Connected to NATS at ${natsUrl}`);
  return natsConn;
}

async function publishTodoEvent(action, todo) {
  try {
    const nc = await getNats();
    const payload = {
      action,
      todo,
      timestamp: new Date().toISOString()
    };
    nc.publish(natsSubject, sc.encode(JSON.stringify(payload)));
    console.log(`[${new Date().toISOString()}] Published NATS event (${action}) for todo id=${todo.id}`);
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Failed to publish NATS event:`, err.message);
  }
}

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS todos (
      id SERIAL PRIMARY KEY,
      text VARCHAR(140) NOT NULL,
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

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString("utf8");
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error("Payload too large"));
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const cleanUrl = (req.url || "/").split("?")[0];

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  if (req.method === "GET" && cleanUrl === "/healthz") {
    try {
      await pool.query("SELECT 1");
      sendJson(res, 200, { status: "ok" });
    } catch (err) {
      sendJson(res, 500, { status: "error", error: err.message });
    }
    return;
  }

  if (req.method === "GET" && cleanUrl === "/todos") {
    try {
      const todos = await listTodos();
      sendJson(res, 200, todos);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return;
  }

  if (req.method === "POST" && cleanUrl === "/todos") {
    try {
      const rawBody = await readRequestBody(req);
      const parsed = rawBody ? JSON.parse(rawBody) : {};
      const text = typeof parsed.todo === "string" ? parsed.todo.trim() : (typeof parsed.text === "string" ? parsed.text.trim() : "");
      if (!text) {
        sendJson(res, 400, { error: "Todo text is required" });
        return;
      }
      if (text.length > 140) {
        sendJson(res, 400, { error: "Todo text must be 140 characters or fewer" });
        return;
      }
      const created = await createTodo(text);
      await publishTodoEvent("created", created);
      sendJson(res, 201, created);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  const putMatch = cleanUrl.match(/^\/todos\/(\d+)$/);
  if (req.method === "PUT" && putMatch) {
    const id = Number(putMatch[1]);
    if (!Number.isInteger(id) || id <= 0) {
      sendJson(res, 400, { error: "Invalid todo id" });
      return;
    }
    try {
      const rawBody = await readRequestBody(req);
      const parsed = rawBody ? JSON.parse(rawBody) : {};
      const doneValue = typeof parsed.done === "boolean" ? parsed.done : true;
      const updated = await updateTodoDone(id, doneValue);
      if (!updated) {
        sendJson(res, 404, { error: "Todo not found" });
        return;
      }
      await publishTodoEvent("updated", updated);
      sendJson(res, 200, updated);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

async function start() {
  await initDb();
  try {
    await getNats();
  } catch (err) {
    console.warn(`[${new Date().toISOString()}] Initial NATS connect warning: ${err.message}`);
  }
  server.listen(port, "0.0.0.0", () => {
    console.log(`Todo backend started in port ${port}`);
  });
}

start().catch((err) => {
  console.error("Failed to start todo backend:", err);
  process.exit(1);
});