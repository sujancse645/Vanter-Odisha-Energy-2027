import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createApp } from "./app.js";
import { createStore } from "./db/store.js";
import { loadEngine, modelsAvailable, MODEL_DIR } from "./ml/engine.js";
import { Ops } from "./services/ops.js";
import { buildAnalytics } from "./services/analytics.js";

const PORT = Number(process.env.PORT || 4100);
if (!modelsAvailable()) { console.error(`Model files missing in ${MODEL_DIR}. Run: python ml/train.py first.`); process.exit(1); }
const engine = loadEngine();
const store = createStore(); await store.connect();
const ops = new Ops(engine, store);
const t = Date.now(); const n = await ops.init();
console.log(`Ops room ready at ${ops.status().clock}: ${n} complaints scored live in ${((Date.now() - t) / 1000).toFixed(1)}s (store: ${store.kind})`);
const app = createApp({ store, engine, ops, analytics: buildAnalytics() });
const dist = path.resolve(process.cwd(), "../client/dist");
if (fs.existsSync(dist)) { app.use(express.static(dist)); app.get(/^\/(?!api).*/, (_q, res) => res.sendFile(path.join(dist, "index.html"))); }
app.listen(PORT, () => console.log(`SAMADHAAN API on http://localhost:${PORT}`));
