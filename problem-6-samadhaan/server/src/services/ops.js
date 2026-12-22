// Operations room: replays the hidden-test intake stream (Feb-Mar 2026) through the live model, as if in real time.
import fs from "node:fs";
import path from "node:path";
import { Stream, toEpoch } from "../ml/stream.js";
import { score, MODEL_DIR } from "../ml/engine.js";

export class Ops {
  constructor(engine, store, { start = process.env.REPLAY_START, backfillHours = 18 } = {}) {
    this.E = engine; this.store = store; this.backfillHours = backfillHours;
    const rows = JSON.parse(fs.readFileSync(path.join(MODEL_DIR, "intake_stream.json"), "utf8"));
    this.rows = rows.map((r, i) => ({ ...r, _i: i, _t: toEpoch(r.complaint_date, r.complaint_time) })).sort((a, b) => a._t - b._t || a._i - b._i);
    this.startT = start ? Math.floor(Date.parse(start + "Z") / 1000) : this.defaultStart();
    this.stream = new Stream(engine.meta);
    this.outages = []; this.cursor = 0;
  }
  // busiest hour of March 2026 in the stream, so the demo opens on a real outage wave
  defaultStart() {
    const mar = this.rows.filter((r) => r.complaint_date >= "2026-03-01");
    const byHour = new Map();
    for (const r of mar) { const h = Math.floor(r._t / 3600); byHour.set(h, (byHour.get(h) || 0) + 1); }
    const peak = [...byHour.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return (peak - 2) * 3600;
  }
  async init() {
    const backFrom = this.startT - this.backfillHours * 3600;
    const docs = [];
    while (this.cursor < this.rows.length && this.rows[this.cursor]._t < this.startT) {
      const r = this.rows[this.cursor++];
      if (r._t >= backFrom) docs.push(this.ingest(r, false)); else this.track(r, this.stream.add(r, r._t));
    }
    await this.store.insertComplaints(docs);
    this.clock = this.startT;
    return docs.length;
  }
  track(r, cl) {
    if (cl.members.length === 3) this.outages.unshift(cl);
    if (this.outages.length > 400) this.outages.pop();
    return cl;
  }
  ingest(r, live = true) {
    const { t, f } = this.stream.features(r);
    const s = score(this.E, r, f, t);
    const cl = this.track(r, this.stream.add(r, t));
    const auto = s.auto_classified && !s.safety_flag;
    const { _i, _t, ...intake } = r;
    return { ...intake, t, received_at: new Date(t * 1000).toISOString(), prediction: s, cluster_id: cl.id,
      status: auto ? "auto" : "queue", live, priority: { red: 2, amber: 1 }[s.safety_level] || 0, features: { b_sec_1h: f.b_sec_1h, b_sec_24h: f.b_sec_24h, b_div_1h: f.b_div_1h } };
  }
  async step(n = 20) {
    const docs = [];
    for (let k = 0; k < n && this.cursor < this.rows.length; k++) docs.push(this.ingest(this.rows[this.cursor++]));
    if (docs.length) this.clock = docs[docs.length - 1].t;
    await this.store.insertComplaints(docs);
    return docs;
  }
  activeOutages() {
    return this.outages.filter((o) => o.members.length >= 3).slice(0, 60).map((o) => ({
      id: o.id, section: o.section, sub_division: o.sub_division, division: o.division, size: o.members.length,
      started: new Date(o.start * 1000).toISOString(), last: new Date(o.last * 1000).toISOString(), active: this.clock - o.last <= 1800,
      tickets_saved: o.members.length - 1 }));
  }
  status() { return { clock: new Date(this.clock * 1000).toISOString(), remaining: this.rows.length - this.cursor, feedback: this.stream.feedback }; }
}
