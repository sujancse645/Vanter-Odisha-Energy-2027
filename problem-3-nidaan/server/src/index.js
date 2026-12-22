import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import express from "express";
import { createApp } from "./app.js"; import { createStore } from "./store.js"; import { loadData } from "./data.js";
const data = loadData(), store = createStore(process.env.MONGO_URI); await store.connect(); const api = createApp({ data, store }), app = express();
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
app.use((q, r, n) => (q.path.startsWith("/api") ? api(q, r, n) : n())); if (fs.existsSync(dist)) { app.use(express.static(dist)); app.get(/.*/, (_q, r) => r.sendFile(path.join(dist, "index.html"))); }
const port = Number(process.env.PORT || 4200); app.listen(port, () => console.log(`NIDAAN on http://localhost:${port} | data: ${data.metrics.demo ? "SYNTHETIC (made up)" : "real results from ml/out"} | cases: ${store.kind}`));
