import { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { Play, Pause, FastForward, Siren, Zap, Bot, Clock4, Radio, MapPin, ChevronRight } from "lucide-react";
import { api, num, pct, clock, hhmm, dur, TypeChip, Spinner, ErrorBox } from "../lib.jsx";

const SPEEDS = [[8, "1×"], [25, "3×"], [60, "8×"]];

export default function Ops() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);
  const seen = useRef(new Set());
  const load = useCallback(() => api.ops().then(setD).catch(setErr), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!playing) return;
    const h = setInterval(async () => { try { await api.step(speed); await load(); } catch (e) { setErr(e); setPlaying(false); } }, 1500);
    return () => clearInterval(h);
  }, [playing, speed, load]);
  if (err) return <div className="pt-8"><ErrorBox error={err} /></div>;
  if (!d) return <Spinner dark />;
  const fresh = (id) => { const f = !seen.current.has(id); seen.current.add(id); return f; };
  const kpi = [
    [Radio, "Complaints, last hour", num(d.last_hour), "text-white"],
    [Siren, "Safety red alerts open", num(d.red), d.red ? "text-rose-400" : "text-white"],
    [Clock4, "Open, likely to miss deadline", num(d.breach_risk_open), "text-amber-300"],
    [Bot, "Classified automatically", pct(d.auto_share, 0), "text-teal-300"],
  ];
  return (
    <div className="pt-6 text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-teal-300"><span className="relative flex h-2 w-2"><span className={`absolute inline-flex h-full w-full rounded-full bg-teal-400 ${playing ? "animate-ping" : ""} opacity-75`} /><span className="relative inline-flex h-2 w-2 rounded-full bg-teal-400" /></span>Live replay · hidden-test stream</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">Ops room</h1>
          <p className="text-sm text-slate-400">Real Feb–Mar 2026 intake, scored by the model one complaint at a time, as it arrives.</p>
        </div>
        <div className="dark-card flex items-center gap-3 px-4 py-3">
          <div className="text-right"><p className="text-[11px] uppercase tracking-wider text-slate-400">Replay clock</p><p className="font-mono text-lg font-semibold text-white">{clock(d.clock)}</p></div>
          <button onClick={() => setPlaying(!playing)} className={`btn ${playing ? "bg-white/10 text-white hover:bg-white/15" : "btn-teal"}`} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause size={16} /> : <Play size={16} />}{playing ? "Pause" : "Play"}</button>
          <div className="flex rounded-xl bg-white/5 p-1">{SPEEDS.map(([n, l]) => <button key={n} onClick={() => setSpeed(n)} className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${speed === n ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"}`}>{l}</button>)}</div>
          <button onClick={async () => { await api.step(60); load(); }} className="btn bg-white/5 px-3 text-white hover:bg-white/10" aria-label="Skip ahead"><FastForward size={16} /></button>
        </div>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpi.map(([I, l, v, c]) => <div key={l} className="dark-card p-5"><p className="flex items-center gap-2 text-xs font-medium text-slate-400"><I size={14} />{l}</p><p className={`mt-2 text-3xl font-extrabold tracking-tight ${c}`}>{v}</p></div>)}
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <section className="dark-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3"><h2 className="font-semibold text-white">Incoming complaints</h2><span className="text-xs text-slate-400">{num(d.open)} waiting for an officer</span></div>
          <ul className="max-h-[560px] divide-y divide-white/5 overflow-y-auto">
            {d.feed.map((c) => {
              const p = c.prediction; const isNew = fresh(c.complaint_id);
              return (
                <li key={c.complaint_id} className={`grid grid-cols-[64px_1fr_auto] items-center gap-3 px-5 py-3 ${isNew ? "slidein" : ""} ${p.safety_level === "red" ? "bg-rose-500/10" : ""}`}>
                  <span className="font-mono text-sm text-slate-400">{hhmm(c.received_at)}</span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5"><TypeChip type={p.type} />
                      {p.safety_level === "red" && <span className="chip bg-rose-500 text-white">Safety · red</span>}
                      {p.safety_level === "amber" && <span className="chip bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30">Safety check</span>}
                      {p.breach_flag && <span className="chip bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">Deadline risk</span>}
                      {c.status === "auto" && <span className="chip bg-teal-400/15 text-teal-300 ring-1 ring-teal-400/30">Auto</span>}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-400"><MapPin size={11} className="mr-1 inline" />{c.section_name} · {c.source} · {c.segment_rural_urban.toLowerCase()}</p>
                  </div>
                  <div className="text-right"><p className="text-sm font-semibold text-white">{dur(p.hours.p50)}</p><p className="text-[11px] text-slate-500">due {dur(p.due_hours)}</p></div>
                </li>);
            })}
          </ul>
        </section>
        <section className="dark-card">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3"><h2 className="flex items-center gap-2 font-semibold text-white"><Zap size={16} className="text-amber-300" />Outage clusters</h2><span className="text-xs text-slate-400">one fault, one ticket</span></div>
          <ul className="max-h-[560px] space-y-2 overflow-y-auto p-4">
            {d.outages.length === 0 && <li className="py-10 text-center text-sm text-slate-500">No clusters yet. Press play.</li>}
            {d.outages.map((o) => (
              <li key={o.id}><Link to={`/queue?cluster=${encodeURIComponent(o.id)}`} className={`block rounded-xl border p-3.5 transition hover:bg-white/5 ${o.active ? "border-amber-400/40 bg-amber-400/[0.06]" : "border-white/10"}`}>
                <div className="flex items-center justify-between"><p className="font-semibold text-white">{o.section}</p>{o.active ? <span className="chip bg-amber-400 text-ink">Active</span> : <span className="chip bg-white/10 text-slate-300">Ended</span>}</div>
                <p className="mt-0.5 text-xs text-slate-400">{o.sub_division} · {o.division}</p>
                <div className="mt-2.5 flex items-center justify-between text-xs"><span className="text-slate-300"><b className="text-lg text-white">{o.size}</b> complaints · {hhmm(o.started)}–{hhmm(o.last)}</span><span className="flex items-center text-teal-300">{o.tickets_saved} tickets merged <ChevronRight size={14} /></span></div>
              </Link></li>))}
          </ul>
        </section>
      </div>
      <p className="mt-6 text-xs text-slate-500">Model decisions use only what was known at the moment of intake. Safety calls are never auto-closed. Officer decisions feed back into the model ({num(d.feedback)} so far).</p>
    </div>
  );
}
