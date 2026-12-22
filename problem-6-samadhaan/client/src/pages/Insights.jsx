import { useEffect, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from "recharts";
import { Inbox, Siren, Clock4, Bot, Zap } from "lucide-react";
import { api, num, pct, Card, Stat, Spinner, ErrorBox, PageHead, ChartTip, legendFmt, TYPE_STYLE } from "../lib.jsx";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Insights() {
  const [a, setA] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => { api.analytics().then(setA).catch(setErr); }, []);
  if (err) return <div className="pt-8"><ErrorBox error={err} /></div>;
  if (!a) return <Spinner />;
  const max = Math.max(...a.heat.flat());
  const types = Object.entries(a.types).sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ k: TYPE_STYLE[k]?.short || k, v, color: TYPE_STYLE[k]?.color }));
  const divs = a.divisions.map((d) => ({ ...d, risk: d.breach_risk / d.complaints, name: d.division.replace(/,/g, ", ") }));
  return (
    <div>
      <PageHead title="Insights" sub={`Whole hidden-test period: ${a.period}. Every figure comes from the model's predictions for complaints it never saw.`} />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Complaints" value={num(a.complaints)} icon={Inbox} />
        <Stat label="Safety checks" value={num(a.safety_flagged)} sub={`${num(a.red_alerts)} red alerts`} icon={Siren} tone="rose" />
        <Stat label="Deadline risk" value={num(a.breach_risk)} sub={pct(a.breach_risk / a.complaints, 0) + " of complaints"} icon={Clock4} tone="amber" />
        <Stat label="Auto-classified" value={pct(a.auto_classified_share, 0)} sub={`${pct(a.auto_routed_share, 0)} auto-routed`} icon={Bot} tone="teal" />
        <Stat label="Outage clusters" value={num(a.outage_clusters)} icon={Zap} tone="sky" />
      </div>
      <Card className="mt-6 p-6">
        <h3 className="font-bold text-ink">Daily complaints and deadline risk</h3>
        <div className="mt-4 h-72"><ResponsiveContainer>
          <AreaChart data={a.daily} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
            <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#14b8a6" stopOpacity={0.35} /><stop offset="100%" stopColor="#14b8a6" stopOpacity={0} /></linearGradient>
              <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f59e0b" stopOpacity={0.4} /><stop offset="100%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid vertical={false} stroke="#eef2f7" />
            <XAxis dataKey="day" tickFormatter={(d) => d.slice(5)} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={24} />
            <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} width={44} />
            <Tooltip content={<ChartTip />} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={legendFmt} />
            <Area dataKey="complaints" name="Complaints" stroke="#14b8a6" strokeWidth={2} fill="url(#g1)" />
            <Area dataKey="breach_risk" name="Likely to miss deadline" stroke="#f59e0b" strokeWidth={2} fill="url(#g2)" />
          </AreaChart></ResponsiveContainer></div>
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-6">
          <h3 className="font-bold text-ink">When complaints arrive</h3><p className="text-sm text-slate-500">Day of week × hour: plan staffing for the dark cells</p>
          <div className="mt-4 overflow-x-auto"><div className="min-w-[560px]">
            {a.heat.map((row, d) => (<div key={d} className="flex items-center gap-1 py-0.5"><span className="w-9 text-xs text-slate-500">{DAYS[d]}</span>
              {row.map((v, h) => <div key={h} title={`${DAYS[d]} ${h}:00 · ${num(v)} complaints`} className="h-6 flex-1 rounded-[4px]" style={{ background: `rgba(11,27,51,${0.05 + 0.95 * (v / max) ** 0.8})` }} />)}</div>))}
            <div className="mt-1 flex gap-1 pl-10 text-[10px] text-slate-400">{Array.from({ length: 24 }, (_, h) => <span key={h} className="flex-1 text-center">{h % 3 === 0 ? h : ""}</span>)}</div>
          </div></div>
        </Card>
        <Card className="p-6">
          <h3 className="font-bold text-ink">Predicted complaint types</h3>
          <div className="mt-4 h-64"><ResponsiveContainer>
            <BarChart data={types} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
              <XAxis type="number" hide /><YAxis type="category" dataKey="k" width={110} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#475569" }} />
              <Tooltip content={<ChartTip />} cursor={{ fill: "#f8fafc" }} />
              <Bar dataKey="v" name="Complaints" radius={[0, 6, 6, 0]}>{types.map((t) => <Cell key={t.k} fill={t.color} />)}</Bar>
            </BarChart></ResponsiveContainer></div>
        </Card>
      </div>
      <Card className="mt-6 overflow-x-auto">
        <div className="px-6 pt-5"><h3 className="font-bold text-ink">Divisions</h3><p className="text-sm text-slate-500">Where deadline risk and safety calls concentrate</p></div>
        <table className="mt-3 w-full min-w-[640px] text-sm">
          <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-3">Division</th><th className="px-4 py-3 text-right">Complaints</th><th className="px-4 py-3">Deadline risk</th><th className="px-4 py-3 text-right">Safety checks</th><th className="px-6 py-3 text-right">Auto</th></tr></thead>
          <tbody>{divs.map((d) => (
            <tr key={d.division} className="border-b border-slate-100 last:border-0">
              <td className="px-6 py-2.5 font-medium text-slate-700">{d.name}</td><td className="px-4 py-2.5 text-right">{num(d.complaints)}</td>
              <td className="px-4 py-2.5"><div className="flex items-center gap-2"><div className="h-2 w-28 rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500" style={{ width: `${d.risk * 100}%` }} /></div><span className="text-xs text-slate-600">{pct(d.risk, 0)}</span></div></td>
              <td className="px-4 py-2.5 text-right">{num(d.safety)}</td><td className="px-6 py-2.5 text-right text-teal-700">{pct(d.auto / d.complaints, 0)}</td>
            </tr>))}</tbody>
        </table>
      </Card>
    </div>
  );
}
