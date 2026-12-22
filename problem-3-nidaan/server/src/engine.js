// Pure logic: patrol planning, feeder diagnosis, case estimate and legal clock.
export const RULES = {
  source: "OERC Distribution (Conditions of Supply) Code 2019, Regs. 160-169",
  max_period_days: 365, objection_days: 7, final_order_days: 30, pay_days: 30,
  note: "Load factor and tariff are entered by the officer from the current OERC orders. The estimate is indicative; the Assessing Officer decides.",
};
const DAY = 86400000;
const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };

// Share of patrols goes to proven areas, the rest to blind spots. Each extra team-day in one area is worth less than the last.
export function planPatrols(areas, { inspections = 300, explore = 0.1, perVisit = 10, maxPerArea = 40, circle } = {}) {
  const pool = areas.filter((a) => !circle || a.circle === circle);
  const cut = median(pool.map((a) => a.recent)), exp = median(pool.map((a) => a.expected));
  const upper = (a) => a.expected + a.uncertainty;
  const blind = (a) => a.recent <= cut && upper(a) >= exp;
  const alloc = new Map(), kind = new Map();
  const run = (cands, budget, value, tag) => {
    let left = budget;
    while (left >= perVisit) {
      let best = null, bv = 0;
      for (const a of cands) { const n = alloc.get(a.id) || 0; if (n + perVisit > maxPerArea) continue; const v = value(a) / (1 + n / 30); if (v > bv) { bv = v; best = a; } }
      if (!best) break;
      alloc.set(best.id, (alloc.get(best.id) || 0) + perVisit); if (!kind.has(best.id)) kind.set(best.id, tag); left -= perVisit;
    }
    return budget - left;
  };
  const nx = Math.round((inspections * explore) / perVisit) * perVisit;
  const usedX = run(pool.filter(blind), nx, upper, "explore");
  const usedP = run(pool.filter((a) => kind.get(a.id) !== "explore"), inspections - usedX, (a) => a.expected, "proven");
  const stops = pool.filter((a) => alloc.has(a.id)).map((a) => {
    const n = alloc.get(a.id);
    return { ...a, inspections: n, kind: kind.get(a.id), expected_total: Math.round(a.expected * n), range: [Math.max(0, Math.round((a.expected - 1.28 * a.uncertainty) * n)), Math.round((a.expected + 1.28 * a.uncertainty) * n)], reason: reason(a, kind.get(a.id), exp) };
  });
  const routes = {};
  for (const s of stops) { const k = `${s.division} · ${s.sub_division}`; const r = (routes[k] ||= { route: k, circle: s.circle, inspections: 0, expected_total: 0, stops: [] }); r.inspections += s.inspections; r.expected_total += s.expected_total; r.stops.push(s); }
  const total = stops.reduce((x, s) => x + s.expected_total, 0), used = usedX + usedP;
  // comparison: same number of visits sent where most past visits went
  let left = used, habit = 0; for (const a of [...pool].sort((x, y) => y.recent - x.recent)) { const n = Math.min(maxPerArea, left); habit += a.expected * n; left -= n; if (left <= 0) break; }
  return { inspections: used, explore_used: usedX, expected_total: total, per_100: used ? Math.round((total / used) * 100) : 0, habit_per_100: used ? Math.round((habit / (used - Math.max(0, left))) * 100) : 0,
    blind_spots: pool.filter(blind).length, thresholds: { visits: cut, expected: exp }, routes: Object.values(routes).sort((a, b) => b.expected_total - a.expected_total) };
}
export const isBlind = (a, t) => a.recent <= t.visits && a.expected + a.uncertainty >= t.expected;
function reason(a, kind, exp) {
  const top = Object.entries(a.mix).sort((x, y) => y[1] - x[1])[0];
  const base = `${a.recent} visits in the last 90 days, ${a.visits} in all; last visit ${a.days_since} days before the data ends.`;
  return kind === "explore" ? `${base} Too little evidence to rule it out: the average assessment could be as high as ₹${Math.round(a.expected + a.uncertainty).toLocaleString("en-IN")}.`
    : `${base} Expected average assessment ₹${a.expected.toLocaleString("en-IN")} (typical area ₹${Math.round(exp).toLocaleString("en-IN")}); if inspected, most likely ${a.likely} (${Math.round(top[1] * 100)}%).`;
}
// Next exploration share: raise it only while blind spots pay at least as well as proven areas.
export function tuneExplore(share, explorePer100, provenPer100) {
  if (explorePer100 == null || provenPer100 == null || !(provenPer100 > 0)) return share;
  const r = explorePer100 / provenPer100; return Math.round(Math.min(0.3, Math.max(0.05, share * (r >= 1 ? 1.5 : r >= 0.8 ? 1 : 0.5))) * 100) / 100;
}

export function diagnose(f, allowance = 8) {
  const flags = [], commercial = Math.max(0, f.true_loss - allowance);
  if (f.estimated) flags.push("No billing record: figures are model estimates from input energy.");
  if (f.negative_months) flags.push(`${f.negative_months} month(s) billed more energy than was supplied: billing-cycle or catch-up bills.`);
  if (f.lag >= 0.3) flags.push(`About ${Math.round(f.lag * 100)}% of each month's energy is billed in the next month.`);
  let action, why;
  if (f.true_loss < 0.5 && f.negative_months) { action = "Check data first"; why = "Loss is near zero with impossible months. Verify the feeder meter and consumer mapping before any field work."; }
  else if (commercial >= f.collection_loss && commercial > 3) { action = "Field audit"; why = `${commercial.toFixed(1)} points of loss are above the ${allowance}% technical allowance. Check meters, unbilled consumers and hooking.`; }
  else if (f.collection_loss > 3) { action = "Collection drive"; why = `Energy is billed, but ${f.collection_loss.toFixed(1)} points are lost because bills are not paid.`; }
  else { action = "Monitor"; why = "Loss is close to the technical allowance and bills are being paid."; }
  return { technical_allowance: allowance, commercial_loss: Math.round(commercial * 100) / 100, action, why, flags };
}

// Units = load x hours x load factor; period capped at 12 months; unauthorised use billed at twice the tariff.
export function assess({ load_kw, load_factor, tariff, days = 365, hours_per_day = 24, already_billed_units = 0, multiple = 2 }) {
  const d = Math.min(days, RULES.max_period_days); const units = load_kw * d * hours_per_day * load_factor;
  const extra = Math.max(0, units - already_billed_units);
  return { days_used: d, capped: days > d, units: Math.round(units), chargeable_units: Math.round(extra), amount: Math.round(extra * tariff * multiple) };
}
export function clock(served, now = Date.now()) {
  if (!served) return null;
  const t = new Date(served).getTime(); const at = (n) => new Date(t + n * DAY).toISOString(); const left = Math.ceil((t + RULES.final_order_days * DAY - now) / DAY);
  return { objection_by: at(RULES.objection_days), final_order_by: at(RULES.final_order_days), days_left: left, state: left < 0 ? "lapsed" : left <= 7 ? "urgent" : "running" };
}
export function auditReport(feeders, month) {
  const rows = feeders.flatMap((f) => { const m = f.months.find((x) => x.m === month); return m ? [{ f, m }] : []; });
  const q = (v) => { const s = String(v); const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
  const head = ["month", "feeder_id", "feeder", "input_kwh", "billed_kwh", "amount_billed_inr", "amount_collected_inr", "billing_efficiency_pct", "collection_efficiency_pct", "atc_loss_pct", "true_loss_pct", "source"];
  const line = ({ f, m }) => { const be = m.input > 0 ? m.billed / m.input : 0, ce = m.amount > 0 ? Math.min(1, m.collected / m.amount) : 0; return [m.m, f.id, f.name, m.input, m.billed, m.amount, m.collected, (be * 100).toFixed(2), (ce * 100).toFixed(2), ((1 - be * ce) * 100).toFixed(2), f.true_loss, f.estimated ? "model estimate" : "utility record"]; };
  return { count: rows.length, csv: [head, ...rows.map(line)].map((r) => r.map(q).join(",")).join("\n") };
}
