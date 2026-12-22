import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceDot } from "recharts";
import { Lock, Server, Plug, CheckCircle2, AlertTriangle } from "lucide-react";
import { api, num, pct, Card, Spinner, PageHead, ChartTip, legendFmt, TYPE_STYLE } from "../lib.jsx";

export default function Model() {
  const [m, setM] = useState(null);
  useEffect(() => { api.meta().then(setM).catch(() => {}); }, []);
  if (!m) return <Spinner />;
  const r = m.metrics, c = r.category, s = r.safety, b = r.deadline_breach, cl = r.clusters, t = r.resolution_time, a = r.automation;
  const rows = [
    ["Category quality", "Average accuracy across the 7 types, rare ones included", pct(c.type_macro_recall.baseline), pct(c.type_macro_recall.samadhaan_balanced), "Baseline: most common type for channel × section × consumer category"],
    ["", "Overall accuracy (most-likely-type mode)", pct(c.type_accuracy.baseline), pct(c.type_accuracy.samadhaan_top1), "Balanced mode trades overall accuracy for rare types"],
    ["Safety-critical recall", "Fire, accident and hospital calls caught", pct(s.baseline_recall), pct(s.check_first_tier.recall), `${pct(s.check_first_tier.flagged_share)} of complaints checked first · red alert tier ${pct(s.red_alert_tier.recall)} recall at ${pct(s.red_alert_tier.flagged_share)}`],
    ["Routing accuracy", "Sent to the office that finally resolved it", pct(r.routing.baseline), pct(r.routing.accuracy), "Office follows from type: section office, meter group or billing group"],
    ["Safe automation", "Routing handled with no person, at ≥95% accuracy", "—", `${pct(a.routing.share)} at ${pct(a.routing.accuracy)}`, `Threshold ${a.routing.threshold} · full classification: ${pct(a.type.share)} automated at ${pct(a.type.accuracy)} (threshold ${a.type.threshold})`],
    ["Resolution time", "Mean error on completion time", `${num(t.MAE_hours.baseline, 0)} h`, `${num(t.MAE_hours.samadhaan, 0)} h`, `P10–P90 range covers ${pct(t.p10_p90_coverage)} · median error ${num(t.median_AE_hours.baseline, 1)} → ${num(t.median_AE_hours.samadhaan, 1)} h (no gain on typical cases)`],
    ["Deadline-breach flagging", "Actual breaches flagged at intake", "—", pct(b.recall), `Precision ${pct(b.precision)} · false flags ${pct(b.false_flag_rate)} of on-time complaints · AUC ${b.AUC}`],
    ["Outage clusters", "Cluster members that close within 1 h of each other", pct(cl.same_for_random_groups), pct(cl.completion_within_1h_of_cluster_median), `${num(cl.tickets_saved)} tickets merged · area-outage share ${pct(cl.area_outage_share_in_clusters)} inside vs ${pct(cl.area_outage_share_outside)} outside`],
  ];
  const byType = Object.entries(c.recall_by_type).map(([k, v]) => ({ k: TYPE_STYLE[k]?.short || k, base: v.baseline * 100, ours: v.samadhaan * 100, n: v.n }));
  const curve = [...s.curve].sort((x, y) => x.flagged_share - y.flagged_share).map((p) => ({ x: +(p.flagged_share * 100).toFixed(1), y: +(p.recall * 100).toFixed(1) }));
  return (
    <div>
      <PageHead title="How it works" sub={`Validation protocol: ${r.protocol}. ${num(r.rows_reported)} complaints reported.`} />
      <Card className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Criterion</th><th className="px-4 py-3">Measure</th><th className="px-4 py-3 text-right">Baseline</th><th className="px-4 py-3 text-right">SAMADHAAN</th><th className="px-5 py-3">Detail</th></tr></thead>
          <tbody>{rows.map(([k, mm, bb, oo, d], i) => (
            <tr key={i} className="border-b border-slate-100 align-top last:border-0"><td className="px-5 py-3 font-semibold text-ink">{k}</td><td className="px-4 py-3 text-slate-700">{mm}</td>
              <td className="px-4 py-3 text-right text-slate-500">{bb}</td><td className="px-4 py-3 text-right font-bold text-teal-700">{oo}</td><td className="px-5 py-3 text-xs text-slate-500">{d}</td></tr>))}</tbody>
        </table>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-6"><h3 className="font-bold text-ink">Accuracy for each complaint type</h3><p className="text-sm text-slate-500">Share of each type identified correctly (recall), validation months</p>
          <div className="mt-4 h-72"><ResponsiveContainer><BarChart data={byType} margin={{ top: 10, right: 8, left: 16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#eef2f7" /><XAxis dataKey="k" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} interval={0} angle={-15} textAnchor="end" height={50} />
            <YAxis unit="%" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} width={40} />
            <Tooltip content={<ChartTip fmt={(v, p) => `${v.toFixed(0)}% (n=${num(p.payload.n)})`} />} cursor={{ fill: "#f8fafc" }} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={legendFmt} />
            <Bar dataKey="base" name="Baseline" fill="#cbd5e1" radius={[5, 5, 0, 0]} /><Bar dataKey="ours" name="SAMADHAAN" fill="#14b8a6" radius={[5, 5, 0, 0]} />
          </BarChart></ResponsiveContainer></div>
          <p className="mt-2 flex gap-2 text-xs text-slate-500"><AlertTriangle size={14} className="shrink-0 text-amber-500" />Without complaint text, "no power · home" and "no power · area" overlap. The balanced mode gives up some of these common types to find the rare ones.</p></Card>
        <Card className="p-6"><h3 className="font-bold text-ink">Safety operating curve</h3><p className="text-sm text-slate-500">Emergency calls caught vs share of complaints an officer checks first (AUC {s.AUC})</p>
          <div className="mt-4 h-72"><ResponsiveContainer><LineChart data={curve} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#eef2f7" /><XAxis dataKey="x" type="number" unit="%" domain={[0, "dataMax"]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
            <YAxis unit="%" domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} width={40} />
            <Tooltip content={<ChartTip fmt={(v) => `${v}%`} />} labelFormatter={(x) => `${x}% checked first`} />
            <Line dataKey="y" name="Caught" stroke="#e11d48" strokeWidth={2.5} dot={{ r: 3 }} />
            <ReferenceDot x={+(s.check_first_tier.flagged_share * 100).toFixed(1)} y={+(s.check_first_tier.recall * 100).toFixed(1)} r={7} fill="#e11d48" stroke="#fff" strokeWidth={2} />
          </LineChart></ResponsiveContainer></div>
          <p className="mt-2 text-xs text-slate-500">Large dot: chosen "check first" setting. A DISCOM can move along this curve to match its staffing.</p></Card>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {[[Lock, "Privacy", ["Masked IDs only; no attempt to identify consumers.", "No complaint text, voice or personal data is stored.", "The challenge data never enters the code repository."]],
          [Server, "Runs in-house", ["Node.js + MongoDB on the DISCOM's own servers; no cloud AI.", "Live scoring in Node measured about 5 ms per complaint, all models included.", `Batch type model in Python: ${num(r.speed.ms_per_1000_complaints_type_model, 0)} ms per 1,000 complaints on 2 CPU threads.`]],
          [Plug, "Integration", ["REST API: POST /api/score returns type, office, time, breach and safety in one call.", "Batch mode: the training script scores a full month to CSV.", "Officer corrections update the live model priors at once and feed monthly retraining."]]].map(([I, h, items]) => (
          <Card key={h} className="p-6"><I className="text-teal-600" size={22} /><h3 className="mt-3 font-bold text-ink">{h}</h3>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-600">{items.map((x) => <li key={x} className="flex gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-teal-600" />{x}</li>)}</ul></Card>))}
      </div>
      <Card className="mt-6 p-6"><h3 className="font-bold text-ink">Response-time rules used</h3><p className="text-sm text-slate-500">From the utility's reference file; urban / rural hours</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{Object.entries(m.rules_hours).map(([k, [u, ru]]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-3 text-sm"><p className="font-semibold text-ink">{TYPE_STYLE[k]?.short || k}</p><p className="text-slate-600">{u} h urban · {ru} h rural</p><p className="mt-0.5 text-xs text-slate-500">{m.rules_note[k]}</p></div>))}</div></Card>
    </div>
  );
}
