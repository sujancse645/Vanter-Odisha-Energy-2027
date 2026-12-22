import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { Booster } from "../src/ml/tree.js";
import { Stream } from "../src/ml/stream.js";
import { loadEngine, modelsAvailable } from "../src/ml/engine.js";
import { createStore } from "../src/db/store.js";
import { Ops } from "../src/services/ops.js";
import { createApp } from "../src/app.js";
import { buildAnalytics } from "../src/services/analytics.js";

const HAS = modelsAvailable();

describe("LightGBM tree evaluator", () => {
  const leaf = (v) => ({ leaf_value: v });
  it("handles numeric splits and NaN routing", () => {
    const b = new Booster({ feature_names: ["a"], objective: "regression", tree_info: [{ tree_structure: { split_feature: 0, threshold: 2, decision_type: "<=", default_left: true, missing_type: "NaN", left_child: leaf(1), right_child: leaf(5) } }] });
    expect(b.predict({ a: 1 })).toBe(1); expect(b.predict({ a: 3 })).toBe(5); expect(b.predict({ a: NaN })).toBe(1);
  });
  it("handles categorical splits and unknown categories", () => {
    const b = new Booster({ feature_names: ["c"], objective: "regression", tree_info: [{ tree_structure: { split_feature: 0, threshold: "1||4", decision_type: "==", default_left: false, missing_type: "None", left_child: leaf(-1), right_child: leaf(1) } }] });
    expect(b.predict({ c: 4 })).toBe(-1); expect(b.predict({ c: 2 })).toBe(1); expect(b.predict({ c: NaN })).toBe(1);
  });
  it("applies softmax for multiclass and sigmoid for binary", () => {
    const mc = new Booster({ feature_names: ["a"], objective: "multiclass num_class:2", num_tree_per_iteration: 2, tree_info: [{ tree_structure: leaf(0) }, { tree_structure: leaf(Math.log(3)) }] });
    const p = mc.predict({ a: 0 }); expect(p[0]).toBeCloseTo(0.25); expect(p[1]).toBeCloseTo(0.75);
    const bin = new Booster({ feature_names: ["a"], objective: "binary sigmoid:1", tree_info: [{ tree_structure: leaf(0) }] });
    expect(bin.predict({ a: 0 })).toBeCloseTo(0.5);
  });
});

describe("Stream features and clusters", () => {
  const meta = { section_rate_per_hour: { S1: 0.5 }, categories: { source: ["IVRS"] }, priors_all: { global: [0.5, 0.5], smoothing: 50, counts: { sec: {}, srcseg: {}, srcsec: {} } },
    priors_recent: { global: [0.5, 0.5], smoothing: 50, counts: { sec: {}, srcseg: {}, srcsec: {} } } };
  const c = (id, time) => ({ complaint_id: id, complaint_date: "2026-03-01", complaint_time: time, section_name: "S1", sub_division_name: "SD", division_name: "D", source: "IVRS", segment_rural_urban: "URBAN" });
  it("counts recent complaints in the section and chains an outage cluster", () => {
    const s = new Stream(meta); let cl;
    for (const [id, tm] of [["a", "10:00:00"], ["b", "10:10:00"], ["c", "10:35:00"]]) { const { t } = s.features(c(id, tm)); cl = s.add(c(id, tm), t); }
    expect(cl.members).toEqual(["a", "b", "c"]);
    const { f } = s.features(c("d", "10:40:00"));
    expect(f.b_sec_15m).toBe(1); expect(f.b_sec_1h).toBe(3); expect(f.b_sec_1h_ratio).toBe(6);
    const { t } = s.features(c("e", "12:00:00")); expect(s.add(c("e", "12:00:00"), t).members).toEqual(["e"]);
  });
  it("learns from officer decisions", () => {
    const s = new Stream(meta); const before = s.features(c("x", "09:00:00")).f.p_sec_1;
    for (let i = 0; i < 20; i++) s.learn(c("x", "09:00:00"), 1);
    expect(s.features(c("x", "09:00:00")).f.p_sec_1).toBeGreaterThan(before); expect(s.feedback).toBe(20);
  });
});

describe.skipIf(!HAS)("API", () => {
  let app, ops;
  beforeAll(async () => {
    const engine = loadEngine(); const store = createStore(null); await store.connect();
    ops = new Ops(engine, store, { backfillHours: 6 }); await ops.init();
    app = createApp({ store, engine, ops, analytics: buildAnalytics() });
  }, 120000);
  it("health and meta", async () => {
    expect((await request(app).get("/api/health")).body.ok).toBe(true);
    const m = (await request(app).get("/api/meta")).body; expect(m.types).toHaveLength(7); expect(m.metrics.category).toBeTruthy();
  });
  it("replays the live stream and grows the feed", async () => {
    const before = (await request(app).get("/api/ops")).body;
    const r = await request(app).post("/api/ops/step?n=25"); expect(r.body.added).toBe(25);
    const after = (await request(app).get("/api/ops")).body; expect(new Date(after.clock) >= new Date(before.clock)).toBe(true);
    expect(after.feed[0].prediction.type).toBeTruthy();
  });
  it("never auto-closes a safety call, and ranks safety first in the queue", async () => {
    const all = (await request(app).get("/api/complaints?limit=100")).body.items;
    for (const c of all) if (c.prediction.safety_flag) expect(c.status).not.toBe("auto");
    const q = (await request(app).get("/api/complaints?view=queue&limit=100")).body.items;
    const firstNonRed = q.findIndex((c) => c.prediction.safety_level !== "red");
    if (firstNonRed >= 0) expect(q.slice(firstNonRed).some((c) => c.prediction.safety_level === "red")).toBe(false);
  });
  it("predictions are well formed", async () => {
    const c = (await request(app).get("/api/complaints?limit=1")).body.items[0];
    const p = c.prediction; const s = Object.values(p.probs).reduce((a, b) => a + b, 0);
    expect(s).toBeGreaterThan(0.98); expect(s).toBeLessThan(1.02);
    expect(p.hours.p10).toBeLessThanOrEqual(p.hours.p50 + 1e-9); expect(p.hours.p50).toBeLessThanOrEqual(p.hours.p90 + 1e-9);
    expect(p.p_breach).toBeGreaterThanOrEqual(0); expect(p.reasons.length).toBeGreaterThan(0);
    expect(["Section Office", "Meter Management Group", "Billing Group"]).toContain(p.office);
  });
  it("records officer accept and override, and learns", async () => {
    const q = (await request(app).get("/api/complaints?view=queue&limit=2")).body.items;
    const a = await request(app).post(`/api/complaints/${q[0].complaint_id}/decision`).send({ action: "accept" });
    expect(a.body.complaint.status).toBe("accepted");
    const o = await request(app).post(`/api/complaints/${q[1].complaint_id}/decision`).send({ action: "override", type: "Billing Matters" });
    expect(o.body.complaint.officer.office).toBe("Billing Group"); expect(o.body.feedback_count).toBe(2);
    expect((await request(app).post(`/api/complaints/${q[1].complaint_id}/decision`).send({ action: "override", type: "Nope" })).status).toBe(400);
  });
  it("scores a new intake and validates input", async () => {
    const m = (await request(app).get("/api/meta")).body;
    const r = await request(app).post("/api/intake").send({ source: "Call Centre", section_name: m.sections[0], category: "DOM_OTH" });
    expect(r.status).toBe(201); expect(r.body.prediction.office).toBeTruthy();
    expect((await request(app).post("/api/intake").send({ source: "Call Centre", section_name: "Nowhere", category: "DOM_OTH" })).status).toBe(400);
    expect((await request(app).post("/api/score").send({ source: "" })).status).toBe(400);
    expect((await request(app).get("/api/complaints/NOPE")).status).toBe(404);
  });
  it("serves whole-period analytics", async () => {
    const a = (await request(app).get("/api/analytics")).body; expect(a.complaints).toBe(122466); expect(a.divisions.length).toBe(20);
  });
});
