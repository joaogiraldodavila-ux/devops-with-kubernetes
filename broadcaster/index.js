const http = require("http");
const { connect, StringCodec } = require("nats");

const port = Number(process.env.PORT) || 3001;
const natsUrl = process.env.NATS_URL || "nats://nats-svc.proyecto.svc.cluster.local:4222";
const natsSubject = process.env.NATS_SUBJECT || "todos.events";
const natsQueueGroup = process.env.NATS_QUEUE_GROUP || "broadcaster-workers";
const webhookUrl = process.env.WEBHOOK_URL || "";
const botUser = process.env.BOT_USER || "bot";
const sc = StringCodec();

function buildChatMessage(eventData) {
  const action = eventData && eventData.action ? eventData.action : "updated";
  const todo = eventData && eventData.todo ? eventData.todo : null;
  if (!todo) {
    return `A todo was ${action}`;
  }
  if (action === "created") {
    return `A new todo was created: "${todo.text}" (id: ${todo.id}, done: ${Boolean(todo.done)})`;
  }
  const statusLabel = todo.done ? "done" : "not done";
  return `Todo updated: "${todo.text}" (id: ${todo.id}) is now ${statusLabel}`;
}

async function forwardToExternalService(payload) {
  if (!webhookUrl) {
    console.log(`[${new Date().toISOString()}] [DRY-RUN / NO WEBHOOK_URL] Payload ready:`, JSON.stringify(payload));
    return;
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const bodyText = await response.text().catch(() => "");
    throw new Error(`Webhook responded with HTTP ${response.status}: ${bodyText}`);
  }

  console.log(`[${new Date().toISOString()}] Forwarded message to external service (HTTP ${response.status}): ${payload.message}`);
}

async function startBroadcaster() {
  const nc = await connect({ servers: natsUrl });
  console.log(`[${new Date().toISOString()}] Broadcaster connected to NATS (${natsUrl}), subject=${natsSubject}, queue=${natsQueueGroup}`);

  const sub = nc.subscribe(natsSubject, { queue: natsQueueGroup });
  (async () => {
    for await (const msg of sub) {
      try {
        const raw = sc.decode(msg.data);
        const parsed = JSON.parse(raw);
        const payload = {
          user: botUser,
          message: buildChatMessage(parsed)
        };
        await forwardToExternalService(payload);
      } catch (err) {
        console.error(`[${new Date().toISOString()}] Error processing NATS message:`, err.message);
      }
    }
  })();

  nc.closed().then(() => {
    console.log(`[${new Date().toISOString()}] NATS connection closed.`);
    process.exit(1);
  });
}

const healthServer = http.createServer((req, res) => {
  const cleanUrl = (req.url || "/").split("?")[0];
  if (req.method === "GET" && cleanUrl === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not found" }));
});

healthServer.listen(port, "0.0.0.0", () => {
  console.log(`Broadcaster health server listening on port ${port}`);
});

startBroadcaster().catch((err) => {
  console.error("Failed to start broadcaster:", err);
  process.exit(1);
});