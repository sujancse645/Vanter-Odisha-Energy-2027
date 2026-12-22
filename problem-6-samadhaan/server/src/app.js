import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { score } from "./ml/engine.js";

const intakeSchema = z.object({
  source: z.string().min(1).max(40), section_name: z.string().min(1).max(80), category: z.string().min(1).max(40),
  segment_rural_urban: z.enum(["RURAL", "URBAN"]).optional(),
});
const decisionSchema = z.object({ action: z.enum(["accept", "override"]), type: z.string().max(60).optional(), officer: z.string().max(60).optional(), note: z.string().max(300).optional() });

export function createApp({ store, engine, ops, analytics }) {
  const app = express();
  app.use(helmet()); app.use(cors()); app.use(express.json({ limit: "50kb" }));
  app.use("/api", rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  const ok = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };
  const bad = (res, e) => res.status(400).json({ error: "invalid input", details: e.issues.slice(0, 5) });
  const meta = engine.meta;
  // where each section sits in the hierarchy (from the intake stream)
  const where = new Map(ops.rows.map((r) => [r.section_name, r]));

  app.get("/api/health", ok(async (_q, res) => res.json({ ok: true, store: store.kind, ...ops.status() })));
  app.get("/api/meta", ok(async (_q, res) => res.json({
    metrics: engine.metrics, types: meta.types, thresholds: meta.thresholds, rules_hours: meta.rules_hours, rules_note: meta.rules_note,
    sources: meta.categories.source, categories: meta.categories.category, sections: meta.categories.section_name, divisions: meta.categories.division_name })));
  app.get("/api/analytics", ok(async (_q, res) => res.json(analytics)));

  app.get("/api/ops", ok(async (_q, res) => {
    const all = await store.all(); const now = ops.clock;
    const recent = all.filter((c) => now - c.t <= 3600);
    const open = all.filter((c) => c.status === "queue");
    res.json({ ...ops.status(), last_hour: recent.length, open: open.length, red: open.filter((c) => c.prediction.safety_level === "red").length,
      breach_risk_open: open.filter((c) => c.prediction.breach_flag).length,
      auto_share: all.length ? all.filter((c) => c.prediction.auto_classified).length / all.length : 0,
      outages: ops.activeOutages().slice(0, 12),
      feed: all.slice(-40).reverse().map(({ features, ...c }) => c) });
  }));
  app.post("/api/ops/step", ok(async (req, res) => {
    const n = Math.max(1, Math.min(200, Number(req.query.n) || 15));
    const docs = await ops.step(n);
    res.json({ added: docs.length, ...ops.status() });
  }));
  app.get("/api/outages", ok(async (_q, res) => res.json(ops.activeOutages())));

  app.get("/api/complaints", ok(async (req, res) => {
    const { view, division, cluster, q } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    res.json(await store.find({ view: view && String(view), division: division && String(division), cluster: cluster && String(cluster), q: q && String(q), page, limit }));
  }));
  app.get("/api/complaints/:id", ok(async (req, res) => {
    const c = await store.get(String(req.params.id)); if (!c) return res.status(404).json({ error: "not found" }); res.json(c);
  }));
  app.post("/api/complaints/:id/decision", ok(async (req, res) => {
    const p = decisionSchema.safeParse(req.body); if (!p.success) return bad(res, p.error);
    const c = await store.get(String(req.params.id)); if (!c) return res.status(404).json({ error: "not found" });
    const type = p.data.action === "accept" ? c.prediction.type : p.data.type;
    const ti = meta.types.indexOf(type); if (ti < 0) return res.status(400).json({ error: "unknown type" });
    ops.stream.learn(c, ti); // feedback loop: officer-confirmed labels update the live priors
    const office = meta.offices[meta.type_office[ti]];
    const updated = await store.update(c.complaint_id, { status: p.data.action === "accept" ? "accepted" : "overridden",
      officer: { action: p.data.action, type, office, officer: p.data.officer || "Officer", note: p.data.note || "", at: new Date().toISOString() } });
    res.json({ ok: true, complaint: updated, feedback_count: ops.stream.feedback });
  }));
  // live intake form: scored at the replay clock, with the stream as it stands
  app.post("/api/intake", ok(async (req, res) => {
    const p = intakeSchema.safeParse(req.body); if (!p.success) return bad(res, p.error);
    const w = where.get(p.data.section_name); if (!w) return res.status(400).json({ error: "unknown section" });
    const d = new Date(ops.clock * 1000 + 60_000);
    const c = { complaint_id: `NEW${Date.now().toString(36).toUpperCase()}`, complaint_date: d.toISOString().slice(0, 10), complaint_time: d.toISOString().slice(11, 19),
      circle_name: w.circle_name, division_name: w.division_name, sub_division_name: w.sub_division_name, section_name: p.data.section_name,
      segment_rural_urban: p.data.segment_rural_urban || w.segment_rural_urban, source: p.data.source, category: p.data.category };
    const doc = ops.ingest({ ...c, _i: -1, _t: Math.floor(d.getTime() / 1000) });
    await store.insertComplaints([doc]);
    res.status(201).json(doc);
  }));
  app.post("/api/score", ok(async (req, res) => {
    // stateless scoring for integration (does not add to the stream)
    const p = intakeSchema.safeParse(req.body); if (!p.success) return bad(res, p.error);
    const w = where.get(p.data.section_name); if (!w) return res.status(400).json({ error: "unknown section" });
    const d = new Date(ops.clock * 1000);
    const c = { ...w, ...p.data, segment_rural_urban: p.data.segment_rural_urban || w.segment_rural_urban, complaint_date: d.toISOString().slice(0, 10), complaint_time: d.toISOString().slice(11, 19) };
    const { t, f } = ops.stream.features(c);
    res.json(score(engine, c, f, t));
  }));
  app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: "server error" }); });
  return app;
}
