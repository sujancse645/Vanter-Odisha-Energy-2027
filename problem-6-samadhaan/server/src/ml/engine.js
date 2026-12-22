import fs from "node:fs";
import path from "node:path";
import { Booster } from "./tree.js";

export const MODEL_DIR = process.env.MODEL_DIR || path.resolve(process.cwd(), "../ml/out");
const FILES = ["meta.json", "model_subtype.json", "model_q10.json", "model_q50.json", "model_q90.json", "model_breach.json", "model_safety.json"];
export const modelsAvailable = (dir = MODEL_DIR) => FILES.every((f) => fs.existsSync(path.join(dir, f)));

let cache = null;
export function loadEngine(dir = MODEL_DIR) {
  if (cache?.dir === dir) return cache;
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const meta = read("meta.json");
  cache = { dir, meta, sub: new Booster(read("model_subtype.json")), q10: new Booster(read("model_q10.json")),
    q50: new Booster(read("model_q50.json")), q90: new Booster(read("model_q90.json")), breach: new Booster(read("model_breach.json")), safety: new Booster(read("model_safety.json")),
    metrics: fs.existsSync(path.join(dir, "metrics.json")) ? read("metrics.json") : null };
  return cache;
}

const r2 = (x) => Math.round(x * 100) / 100;

// Full decision for one complaint from its intake fields and stream features.
export function score(E, c, f, t) {
  const m = E.meta, th = m.thresholds;
  const ps = E.sub.predict(f);
  const pt = new Array(m.types.length).fill(0);
  m.subtypes.forEach(([ty], j) => { pt[m.types.indexOf(ty)] += ps[j]; });
  const adj = pt.map((p, i) => p / m.freq[i] ** th.prior_alpha);
  const ti = adj.indexOf(Math.max(...adj));
  let sj = -1, sb = -1;
  m.subtypes.forEach(([ty], j) => { if (m.types.indexOf(ty) === ti && ps[j] > sb) { sb = ps[j]; sj = j; } });
  const po = [0, 0, 0]; pt.forEach((p, i) => { po[m.type_office[i]] += p; });
  const oi = po.indexOf(Math.max(...po));
  const top = Math.max(...pt);
  const h10 = Math.expm1(E.q10.predict(f)), h50 = Math.expm1(E.q50.predict(f)), h90 = Math.expm1(E.q90.predict(f));
  const pb = E.breach.predict(f);
  const ty = m.types[ti];
  const urban = c.segment_rural_urban === "URBAN";
  const limit = m.rules_hours[ty][urban ? 0 : 1];
  const pSafety = E.safety.predict(f);
  const safety = pSafety >= th.safety_red ? "red" : pSafety >= th.safety_amber ? "amber" : "none";
  return {
    type: ty, sub_type: m.subtypes[sj][1], office: m.offices[oi],
    probs: Object.fromEntries(m.types.map((x, i) => [x, r2(pt[i] * 100) / 100])),
    confidence: r2(top), office_confidence: r2(po[oi]),
    auto_classified: top >= th.auto_type, auto_routed: po[oi] >= th.auto_office,
    safety_flag: safety !== "none", safety_level: safety, p_safety: Math.round(pSafety * 1e5) / 1e5,
    hours: { p10: r2(h10), p50: r2(h50), p90: r2(h90) },
    due_hours: limit, due_at: new Date((t + limit * 3600) * 1000).toISOString(), rule: m.rules_note[ty],
    p_breach: r2(pb), breach_flag: pb >= th.breach,
    reasons: reasons(E, c, f, ti, pt, safety),
  };
}

// Plain-language reasons from the signals that drive the model.
function reasons(E, c, f, ti, pt, safety) {
  const m = E.meta, out = [];
  if (f.b_sec_1h >= 3) out.push({ k: "burst", text: `${f.b_sec_1h} other complaints from ${c.section_name} in the last hour (${r2(f.b_sec_1h_ratio)}× its usual rate): points to an area fault.` });
  else if (f.b_sec_24h <= 1) out.push({ k: "quiet", text: `Section was quiet: ${f.b_sec_24h} complaint(s) in 24 hours, so a single-home problem is more likely.` });
  const ch = m.types.map((_, i) => f[`p_srcseg_${i}`]); const ci = ch.indexOf(Math.max(...ch));
  out.push({ k: "channel", text: `${Math.round(ch[ci] * 100)}% of ${c.source} complaints from ${c.segment_rural_urban.toLowerCase()} areas are "${m.types[ci]}".` });
  const sec = f[`p_srcsec_${ti}`];
  if (sec > 0.02) out.push({ k: "section", text: `In this section, ${Math.round(sec * 100)}% of ${c.source} complaints were "${m.types[ti]}".` });
  if (f.night) out.push({ k: "time", text: "Raised at night, when supply faults dominate." });
  if (safety !== "none") out.unshift({ k: "safety", text: safety === "red" ? "Strongly matches past fire, accident and hospital calls: red alert, an officer must call back now." : "Resembles past fire, accident and hospital calls: checked by an officer first, never auto-closed." });
  return out;
}
