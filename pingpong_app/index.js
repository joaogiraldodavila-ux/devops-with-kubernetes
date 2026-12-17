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
    CREATE TABLE IF NOT EXISTS pingpong_counter (
      id INTEGER PRIMARY KEY,
      counter INTEGER NOT NULL
    )
  `);
  await pool.query(`
    INSERT INTO pingpong_counter (id, counter)
    VALUES (1, 0)
    ON CONFLICT (id) DO NOTHING
  `);
}

async function getCounter() {
  const result = await pool.query("SELECT counter FROM pingpong_counter WHERE id = 1");
  return result.rows.length > 0 ? Number(result.rows[0].counter) : 0;
}

async function incrementCounter() {
  const result = await pool.query(`
    UPDATE pingpong_counter
    SET counter = counter + 1
    WHERE id = 1
    RETURNING counter
  `);
  return Number(result.rows[0].counter);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/healthz") {
      await pool.query("SELECT 1");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("ok");
      return;
    }

    if (req.method === "GET" && req.url === "/pings") {
      const counter = await incrementCounter();
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`${counter}`);
      return;
    }

    if (req.method === "GET" && req.url === "/pingpong") {
      const counter = await getCounter();
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`pong ${counter}\n`);
      return;
    }

    if (req.method === "GET" && req.url === "/") {
      const counter = await getCounter();
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`pong ${counter}\n`);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    if (req.method === "GET" && req.url === "/healthz") {
      res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Database not ready: ${err.message}`);
      return;
    }

    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Database error: ${err.message}\n`);
  }
});

(async () => {
  try {
    await initDb();
    server.listen(port, "0.0.0.0", () => {
      console.log(`Ping-pong server started in port ${port}`);
    });
  } catch (err) {
    console.error("Failed to initialize database:", err.message);
    process.exit(1);
  }
})();
