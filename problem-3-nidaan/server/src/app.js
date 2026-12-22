import express from "express"; import cors from "cors"; import helmet from "helmet"; import { rateLimit } from "express-rate-limit"; import { z } from "zod";
import { planPatrols, diagnose, assess, clock, auditReport, isBlind, tuneExplore, RULES } from "./engine.js"; import { newId } from "./store.js";

const pct = z.coerce.number().min(0).max(30).default(8);
const Plan = z.object({ inspections: z.number().int().min(10).max(5000).default(300), explore: z.number().min(0).max(0.5).default(0.1), circle: z.string().max(80).optional() });
const Assess = z.object({ load_kw: z.number().positive().max(10000), load_factor: z.number().positive().max(1), tariff: z.number().positive().max(50), days: z.number().int().positive().max(3650).default(365), hours_per_day: z.number().positive().max(24).default(24), already_billed_units: z.number().min(0).max(1e8).default(0) });
const NewCase = Assess.extend({ area: z.string().min(1).max(200), finding: z.enum(["DT", "DAE", "UUE", "FSMTR", "NOIRR"]), kind: z.enum(["proven", "explore"]).default("proven"), note: z.string().max(500).default("") });
const NEXT = { draft: ["served", "closed"], served: ["final", "closed"], final: ["collected", "closed"], collected: [], closed: [] };
const Move = z.object({ stage: z.enum(["served", "final", "collected", "closed"]), officer: z.string().trim().min(2).max(60), collected: z.number().min(0).max(1e9).optional() });

export function createApp({ data, store }) {
  const { feeders, areas, metrics } = data; const byId = new Map(feeders.map((f) => [f.id, f])); const app = express();
  app.use(helmet({ contentSecurityPolicy: { directives: { "font-src": ["'self'", "https://fonts.gstatic.com"], "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"], "upgrade-insecure-requests": null } } }));
  if (process.env.CORS_ORIGIN) app.use(cors({ origin: process.env.CORS_ORIGIN }));
  app.use(express.json({ limit: "50kb" })); app.use("/api", rateLimit({ windowMs: 60000, limit: 400, standardHeaders: true, legacyHeaders: false }));
  const h = (fn) => async (q, r, n) => { try { await fn(q, r); } catch (e) { if (e instanceof z.ZodError) r.status(400).json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }); else n(e); } };
  const slim = ({ months, ...f }, a) => ({ ...f, ...diagnose(f, a), spark: months.map((m) => (m.input > 0 ? Math.round((1 - m.billed / m.input) * 100) : 0)) });
  const view = (c) => ({ ...c, clock: c.stage === "served" ? clock(c.served_at) : null });

  app.get("/api/health", (_q, r) => r.json({ ok: true, store: store.kind, demo: !!metrics.demo }));
  app.get("/api/meta", (_q, r) => r.json({ metrics, rules: RULES, circles: [...new Set(areas.map((a) => a.circle))].sort(), months: [...new Set(feeders.flatMap((f) => f.months.map((m) => m.m)))].sort() }));
  app.get("/api/overview", h((q, r) => {
    const a = pct.parse(q.query.allowance), real = feeders.filter((f) => !f.estimated), s = (k) => real.reduce((x, f) => x + f[k], 0), I = s("input"), B = s("billed"), A = s("amount"), C = s("collected");
    const be = B / I, ce = Math.min(1, C / A), actions = {}; for (const f of feeders) { const k = diagnose(f, a).action; (actions[k] ||= { n: 0, value: 0 }).n++; actions[k].value += f.lost_value; }
    const tot = feeders.reduce((x, f) => x + f.lost_value, 0); let cum = 0; const conc = feeders.map((f, i) => ({ n: i + 1, share: tot ? Math.round(((cum += f.lost_value) / tot) * 1000) / 10 : 0 })).filter((_, i) => i % Math.max(1, Math.floor(feeders.length / 60)) === 0);
    r.json({ input: I, billed: B, amount: A, collected: C, billing_eff: be, collection_eff: ce, atc: (1 - be * ce) * 100, lost_value: tot, feeders: feeders.length, with_records: real.length, negative_feeders: real.filter((f) => f.negative_months).length, actions, concentration: conc, top: feeders.slice(0, 6).map((f) => slim(f, a)), timeline: metrics.timeline });
  }));
  app.get("/api/feeders", h((q, r) => {
    const a = pct.parse(q.query.allowance), t = String(q.query.q || "").toLowerCase(), act = String(q.query.action || ""), page = Math.max(1, Number(q.query.page) || 1), sort = ["lost_value", "true_loss", "atc", "collection_loss"].includes(q.query.sort) ? q.query.sort : "lost_value";
    const l = feeders.map((f) => slim(f, a)).filter((f) => (!t || `${f.name} ${f.id}`.toLowerCase().includes(t)) && (!act || f.action === act)).sort((x, y) => y[sort] - x[sort]);
    r.json({ total: l.length, page, pages: Math.max(1, Math.ceil(l.length / 14)), items: l.slice((page - 1) * 14, page * 14) });
  }));
  app.get("/api/feeders/:id", h((q, r) => { const f = byId.get(q.params.id); if (!f) return r.status(404).json({ error: "Feeder not found" }); r.json({ ...f, ...diagnose(f, pct.parse(q.query.allowance)) }); }));
  app.get("/api/areas", (_q, r) => { const p = planPatrols(areas, { inspections: 10 }); r.json({ thresholds: p.thresholds, items: areas.map(({ mix, ...a }) => ({ ...a, blind: isBlind(a, p.thresholds) })) }); });
  app.post("/api/plan", h((q, r) => r.json(planPatrols(areas, Plan.parse(q.body)))));
  app.post("/api/assess", h((q, r) => r.json(assess(Assess.parse(q.body)))));
  app.get("/api/audit/:month", h((q, r) => { const m = z.string().regex(/^\d{4}-\d{2}$/).parse(q.params.month); const o = auditReport(feeders, m); if (!o.count) return r.status(404).json({ error: "No records for that month" }); r.type("text/csv").attachment(`feeder_audit_${m}.csv`).send(o.csv); }));
  app.get("/api/cases", h(async (_q, r) => {
    const l = (await store.list()).map(view), done = l.filter((c) => c.stage === "collected"), per = (k) => { const x = l.filter((c) => c.kind === k && c.stage !== "draft"); return x.length ? (x.reduce((s, c) => s + (c.collected || 0), 0) / x.length) * 100 : null; };
    const e = per("explore"), p = per("proven"), enough = ["explore", "proven"].every((k) => l.filter((c) => c.kind === k && c.stage !== "draft").length >= 30);
    r.json({ items: l, assessed: l.reduce((s, c) => s + c.estimate.amount, 0), collected: done.reduce((s, c) => s + (c.collected || 0), 0), urgent: l.filter((c) => c.clock?.state === "urgent").length, learning: { enough, explore_per_100: e, proven_per_100: p, next_share: enough ? tuneExplore(0.1, e, p) : 0.1 } });
  }));
  app.post("/api/cases", h(async (q, r) => { const { area, finding, kind, note, ...i } = NewCase.parse(q.body), now = new Date().toISOString(); r.status(201).json(view(await store.put({ id: newId(), area, finding, kind, note, load_kw: i.load_kw, inputs: i, estimate: assess(i), stage: "draft", served_at: null, collected: 0, created_at: now, history: [{ at: now, stage: "draft", by: "system" }] }))); }));
  app.post("/api/cases/:id/move", h(async (q, r) => {
    const m = Move.parse(q.body), c = await store.get(q.params.id); if (!c) return r.status(404).json({ error: "Case not found" });
    if (!NEXT[c.stage].includes(m.stage)) return r.status(409).json({ error: `A ${c.stage} case cannot move to ${m.stage}` });
    if (m.stage === "final" && clock(c.served_at).state === "lapsed") return r.status(409).json({ error: "The 30-day limit has passed: this provisional order has lapsed." });
    if (m.stage === "collected" && m.collected === undefined) return r.status(400).json({ error: "Enter the amount collected" });
    const now = new Date().toISOString(); r.json(view(await store.put({ ...c, stage: m.stage, served_at: m.stage === "served" ? now : c.served_at, collected: m.stage === "collected" ? m.collected : c.collected, history: [...c.history, { at: now, stage: m.stage, by: m.officer }] })));
  }));
  app.use("/api", (_q, r) => r.status(404).json({ error: "Not found" }));
  app.use((e, _q, r, _n) => { if (e.type === "entity.parse.failed") return r.status(400).json({ error: "Invalid JSON" }); console.error(e); r.status(500).json({ error: "Server error" }); });
  return app;
}
