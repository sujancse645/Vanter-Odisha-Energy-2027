import { useState } from "react";
import { Check, PencilLine, Siren, Clock4, Route, Info, Building2, Bot } from "lucide-react";
import { api, dur, clock, pct, TYPE_STYLE, TypeChip } from "../lib.jsx";

// Full decision card: prediction, reasons, probabilities, deadline, officer accept / override.
export default function Decision({ c, types, onDone }) {
  const p = c.prediction;
  const [mode, setMode] = useState(null);
  const [pick, setPick] = useState(p.type);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const decided = ["accepted", "overridden"].includes(c.status);
  const act = async (action) => {
    setBusy(true);
    try { const r = await api.decide(c.complaint_id, { action, type: action === "override" ? pick : undefined }); setMsg(`Saved. The model has learned from ${r.feedback_count} officer decision(s).`); onDone?.(r.complaint); }
    catch (e) { setMsg(e.message); } finally { setBusy(false); setMode(null); }
  };
  const probs = Object.entries(p.probs).sort((a, b) => b[1] - a[1]);
  const breachPct = Math.round(p.p_breach * 100);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="font-mono text-sm font-semibold text-ink">{c.complaint_id}</p><p className="text-sm text-slate-500">{clock(c.received_at)} · {c.source} · {c.category}</p><p className="text-sm text-slate-500">{c.section_name} · {c.sub_division_name} · {c.division_name}</p></div>
        <div className="flex flex-wrap gap-1.5">{c.status === "auto" && <span className="chip bg-teal-50 text-teal-700 ring-1 ring-teal-200"><Bot size={12} />Auto-classified</span>}
          {decided && <span className="chip bg-slate-100 text-slate-700 ring-1 ring-slate-200">{c.status === "accepted" ? "Accepted" : "Overridden"} by officer</span>}</div>
      </div>
      {p.safety_flag && <div className={`flex gap-3 rounded-xl p-4 text-sm ${p.safety_level === "red" ? "bg-rose-600 text-white pulse-red" : "border border-rose-200 bg-rose-50 text-rose-900"}`}><Siren size={20} className="shrink-0" /><div><b>{p.safety_level === "red" ? "Safety red alert" : "Safety check first"}</b><p className="opacity-90">Possible fire, accident or hospital supply problem. Call the consumer back before routine work.</p></div></div>}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Complaint type</p><div className="mt-1.5"><TypeChip type={p.type} full /></div><p className="mt-1 text-xs text-slate-500">{p.sub_type} · {pct(p.confidence, 0)} sure</p></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="flex items-center gap-1 text-xs text-slate-500"><Route size={12} />Route to</p><p className="mt-1.5 font-semibold text-ink">{p.office}</p><p className="mt-1 text-xs text-slate-500">{pct(p.office_confidence, 0)} sure{p.auto_routed ? " · auto" : ""}</p></div>
        <div className="rounded-xl bg-slate-50 p-4"><p className="flex items-center gap-1 text-xs text-slate-500"><Clock4 size={12} />Expected fix</p><p className="mt-1.5 font-semibold text-ink">{dur(p.hours.p50)}</p><p className="mt-1 text-xs text-slate-500">likely {dur(p.hours.p10)} – {dur(p.hours.p90)}</p></div>
      </div>
      <div className="rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between text-sm"><span className="font-semibold text-ink">Deadline: {dur(p.due_hours)}</span><span className={`chip ${p.breach_flag ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-700"}`}>{breachPct}% chance of missing it</span></div>
        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${p.breach_flag ? "bg-gradient-to-r from-amber-400 to-rose-500" : "bg-emerald-500"}`} style={{ width: `${breachPct}%` }} /></div>
        <p className="mt-2 text-xs text-slate-500">Rule: {p.rule} · due {clock(p.due_at)}</p>
      </div>
      <div><h4 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><Info size={15} />Why</h4>
        <ul className="mt-2 space-y-1.5 text-sm text-slate-600">{p.reasons.map((r) => <li key={r.k} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />{r.text}</li>)}</ul></div>
      <div><h4 className="text-sm font-semibold text-ink">Model scores</h4>
        <div className="mt-2 space-y-1.5">{probs.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[130px_1fr_44px] items-center gap-2 text-xs"><span className="truncate text-slate-600">{TYPE_STYLE[k]?.short || k}</span>
            <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.max(1, v * 100)}%`, background: TYPE_STYLE[k]?.color }} /></div><span className="text-right font-mono text-slate-500">{pct(v, 0)}</span></div>))}</div></div>
      {!decided ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          <button disabled={busy} onClick={() => act("accept")} className="btn-teal"><Check size={16} />Accept</button>
          {mode !== "override" ? <button disabled={busy} onClick={() => setMode("override")} className="btn-ghost"><PencilLine size={16} />Override</button> : (
            <div className="flex flex-1 flex-wrap gap-2"><select className="input w-auto flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Correct type">{types.map((t) => <option key={t}>{t}</option>)}</select>
              <button disabled={busy} onClick={() => act("override")} className="btn-primary">Save correction</button></div>)}
        </div>
      ) : <p className="flex items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-600"><Building2 size={15} />{c.officer.type} → {c.officer.office}</p>}
      {msg && <p className="text-sm text-teal-700">{msg}</p>}
    </div>
  );
}
