// Parity: Node features + Node model vs Python, on the first 3,000 hidden-test complaints.
// Replays the val+test intake stream in time order through the JS Stream, exactly as the live server does.
import fs from "node:fs";
import path from "node:path";
import { loadEngine, MODEL_DIR } from "../src/ml/engine.js";
import { Stream, toEpoch } from "../src/ml/stream.js";

const E = loadEngine();
const py = JSON.parse(fs.readFileSync(path.join(MODEL_DIR, "parity_sample.json"), "utf8"));
const want = new Map(py.map((r) => [r.complaint_id, r]));
const rows = JSON.parse(fs.readFileSync(path.join(MODEL_DIR, "intake_stream.json"), "utf8"))
  .map((r, i) => ({ ...r, _i: i, _t: toEpoch(r.complaint_date, r.complaint_time) })).sort((a, b) => a._t - b._t || a._i - b._i);
const S = new Stream(E.meta);
const feats = E.meta.features, cats = E.meta.categories;
let n = 0, maxF = 0, worstF = null, maxP = 0, maxH = 0, maxB = 0, maxS = 0;
for (const r of rows) {
  const { t, f } = S.features(r);
  const p = want.get(r.complaint_id);
  if (p) {
    n++;
    for (const k of feats) {
      const pv = k in cats ? cats[k].indexOf(p[k]) : p[k];
      const jv = f[k];
      const d = (pv === null && Number.isNaN(jv)) ? 0 : Math.abs((pv ?? NaN) - jv);
      if (!(d <= 1e-4)) { if (Number.isNaN(d) || d > maxF) { maxF = Number.isNaN(d) ? Infinity : d; worstF = { id: r.complaint_id, k, py: pv, js: jv }; } }
    }
    const ps = E.sub.predict(f); const pt = new Array(E.meta.types.length).fill(0);
    E.meta.subtypes.forEach(([ty], j) => { pt[E.meta.types.indexOf(ty)] += ps[j]; });
    pt.forEach((v, i) => { maxP = Math.max(maxP, Math.abs(v - p.p_type[i])); });
    maxH = Math.max(maxH, Math.abs(Math.expm1(E.q50.predict(f)) - p.h50) / Math.max(1, p.h50));
    maxB = Math.max(maxB, Math.abs(E.breach.predict(f) - p.p_breach));
    maxS = Math.max(maxS, Math.abs(E.safety.predict(f) - p.p_safety));
  }
  S.add(r, t);
}
const res = { rows_checked: n, features: feats.length, max_feature_diff: maxF, worst_feature: worstF, max_type_prob_diff: maxP, max_hours_rel_diff: maxH, max_breach_prob_diff: maxB, max_safety_prob_diff: maxS };
console.log(JSON.stringify(res, null, 1));
process.exit(n === py.length && maxF <= 1e-4 && maxP < 1e-3 && maxH < 1e-6 && maxB < 1e-6 && maxS < 1e-4 ? 0 : 1);
