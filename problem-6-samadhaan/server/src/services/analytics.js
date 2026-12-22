// Whole hidden-test period (Feb-Mar 2026) analytics from the batch predictions file written by ml/train.py.
import fs from "node:fs";
import path from "node:path";
import { MODEL_DIR } from "../ml/engine.js";

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/); const head = lines[0].split(",");
  return lines.slice(1).map((l) => { const v = l.split(","); const o = {}; head.forEach((h, i) => { o[h] = v[i]; }); return o; });
}

export function buildAnalytics(file = path.join(MODEL_DIR, "submission_ps6_vanter.csv"), intakeFile = path.join(MODEL_DIR, "intake_stream.json")) {
  if (!fs.existsSync(file)) return null;
  const pred = parseCsv(fs.readFileSync(file, "utf8"));
  const intake = new Map(JSON.parse(fs.readFileSync(intakeFile, "utf8")).map((r) => [r.complaint_id, r]));
  const div = {}, types = {}, heat = Array.from({ length: 7 }, () => new Array(24).fill(0)), daily = {}, src = {};
  let safety = 0, red = 0, breach = 0, autoC = 0, autoR = 0; const cl = new Set();
  for (const p of pred) {
    const r = intake.get(p.complaint_id); if (!r) continue;
    const d = (div[r.division_name] ||= { division: r.division_name, complaints: 0, breach_risk: 0, safety: 0, auto: 0 });
    d.complaints++; d.breach_risk += +p.breach_flag; d.safety += +p.safety_flag; d.auto += +p.auto_classified;
    types[p.complaint_type] = (types[p.complaint_type] || 0) + 1;
    const dt = new Date(`${r.complaint_date}T${r.complaint_time}Z`); heat[(dt.getUTCDay() + 6) % 7][dt.getUTCHours()]++;
    const day = r.complaint_date.slice(0, 10); const x = (daily[day] ||= { day, complaints: 0, breach_risk: 0, safety: 0 });
    x.complaints++; x.breach_risk += +p.breach_flag; x.safety += +p.safety_flag;
    src[r.source] = (src[r.source] || 0) + 1;
    safety += +p.safety_flag; red += +p.safety_red; breach += +p.breach_flag; autoC += +p.auto_classified; autoR += +p.auto_routed;
    if (p.cluster_id !== "-1") cl.add(p.cluster_id);
  }
  const n = pred.length;
  return { period: "Feb-Mar 2026 (hidden test, predicted)", complaints: n, safety_flagged: safety, red_alerts: red, breach_risk: breach,
    auto_classified_share: autoC / n, auto_routed_share: autoR / n, outage_clusters: cl.size,
    divisions: Object.values(div).sort((a, b) => b.complaints - a.complaints), types, heat, daily: Object.values(daily).sort((a, b) => a.day.localeCompare(b.day)), sources: src };
}
