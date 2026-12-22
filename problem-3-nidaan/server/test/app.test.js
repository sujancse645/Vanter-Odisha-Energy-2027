import { describe, it, expect, beforeAll } from "vitest"; import request from "supertest";
import { planPatrols, assess, clock, diagnose, tuneExplore, auditReport } from "../src/engine.js"; import { createApp } from "../src/app.js"; import { createStore } from "../src/store.js"; import { loadData, DEMO } from "../src/data.js";
const data = loadData(DEMO); let app; beforeAll(() => { app = createApp({ data, store: createStore() }); });
const body = { load_kw: 2, load_factor: 0.3, tariff: 5, days: 100 };
describe("engine", () => {
  it("assesses load x hours x factor at twice tariff, capped at 12 months", () => { expect(assess(body)).toMatchObject({ units: 1440, amount: 14400, capped: false }); expect(assess({ ...body, days: 900 })).toMatchObject({ days_used: 365, capped: true }); expect(assess({ ...body, already_billed_units: 9999 }).amount).toBe(0); });
  it("runs the 30-day clock", () => { const n = Date.parse("2026-12-22T00:00:00Z"), s = (d) => new Date(n - d * 864e5).toISOString(); expect(clock(s(1), n)).toMatchObject({ days_left: 29, state: "running" }); expect(clock(s(25), n).state).toBe("urgent"); expect(clock(s(31), n).state).toBe("lapsed"); });
  it("keeps the patrol budget and the exploration share", () => { const p = planPatrols(data.areas, { inspections: 300, explore: 0.2 }); expect(p.inspections).toBe(300); expect(p.explore_used).toBe(60); expect(p.routes.reduce((s, r) => s + r.inspections, 0)).toBe(300); expect(planPatrols(data.areas, { inspections: 300, explore: 0 }).explore_used).toBe(0); });
  it("cuts exploration when it does not pay", () => { expect(tuneExplore(0.1, 50, 100)).toBe(0.05); expect(tuneExplore(0.1, 120, 100)).toBe(0.15); expect(tuneExplore(0.1, null, 100)).toBe(0.1); });
  it("separates billing from collection problems", () => { const f = { true_loss: 9, collection_loss: 20, negative_months: 0, lag: 0 }; expect(diagnose(f).action).toBe("Collection drive"); expect(diagnose({ ...f, true_loss: 40 }).action).toBe("Field audit"); });
  it("neutralises spreadsheet formulas in exports", () => { const r = auditReport([{ id: "1", name: "=1+1", true_loss: 1, months: [{ m: "2026-01", input: 10, billed: 9, amount: 9, collected: 9 }] }], "2026-01"); expect(r.csv).toContain(`"'=1+1"`); });
});
describe("api", () => {
  it("serves overview, feeders and areas", async () => { const o = (await request(app).get("/api/overview")).body; expect(o.atc).toBeGreaterThan(0); const f = (await request(app).get("/api/feeders?sort=true_loss")).body; expect(f.items[0].true_loss).toBeGreaterThanOrEqual(f.items[1].true_loss); expect((await request(app).get(`/api/feeders/${encodeURIComponent(f.items[0].id)}`)).body.months.length).toBeGreaterThan(0); expect((await request(app).get("/api/areas")).body.items.length).toBe(data.areas.length); expect((await request(app).get("/api/feeders/none")).status).toBe(404); });
  it("rejects bad input", async () => { expect((await request(app).post("/api/plan").send({ explore: 3 })).status).toBe(400); expect((await request(app).post("/api/assess").send({})).status).toBe(400); expect((await request(app).get("/api/audit/x")).status).toBe(400); expect((await request(app).get("/api/overview?allowance=abc")).status).toBe(400); });
  it("exports a monthly audit", async () => { const m = (await request(app).get("/api/meta")).body.months[3]; const r = await request(app).get(`/api/audit/${m}`); expect(r.headers["content-type"]).toContain("csv"); });
  it("moves a case only through legal steps, with an officer's name", async () => {
    const c = (await request(app).post("/api/cases").send({ ...body, area: "A", finding: "DT" })).body; const mv = (b) => request(app).post(`/api/cases/${c.id}/move`).send(b);
    expect(c.stage).toBe("draft"); expect((await mv({ stage: "final", officer: "SDO" })).status).toBe(409); expect((await mv({ stage: "served" })).status).toBe(400); expect((await mv({ stage: "served", officer: "SDO" })).body.clock.days_left).toBe(30);
    expect((await mv({ stage: "final", officer: "SDO" })).body.stage).toBe("final"); expect((await mv({ stage: "collected", officer: "SDO" })).status).toBe(400); expect((await mv({ stage: "collected", officer: "SDO", collected: 5000 })).body.collected).toBe(5000); expect((await request(app).get("/api/cases")).body.collected).toBe(5000);
  });
});
