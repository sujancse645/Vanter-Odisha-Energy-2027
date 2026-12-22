import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { ArrowRight, Radio, Siren, Route, Bot, Clock4, Zap, MessageSquareText, ShieldCheck, Sparkles } from "lucide-react";
import { api, pct, num } from "../lib.jsx";

export default function Home() {
  const [m, setM] = useState(null);
  useEffect(() => { api.meta().then((d) => setM(d.metrics)).catch(() => {}); }, []);
  const c = m?.category, s = m?.safety, cl = m?.clusters;
  const lift = c ? Math.round((c.type_macro_recall.samadhaan_balanced / c.type_macro_recall.baseline - 1) * 100) : null;
  const tiles = m ? [
    [Siren, "Safety calls caught", pct(s.check_first_tier.recall, 0), `vs ${pct(s.baseline_recall, 0)} for the baseline`, "rose"],
    [Sparkles, "Better average across types", `+${lift}%`, "rare types gain most; common no-power and meter types drop", "teal"],
    [Route, "Routed to the right office", pct(m.routing.accuracy, 1), `${pct(m.automation.routing.share, 0)} routed with no person`, "sky"],
    [Zap, "Tickets merged into outages", num(cl.tickets_saved), `${pct(cl.completion_within_1h_of_cluster_median, 0)} of cluster members close together`, "amber"],
  ] : [];
  const tone = { rose: "from-rose-500 to-pink-500", teal: "from-teal-400 to-emerald-500", sky: "from-sky-400 to-indigo-500", amber: "from-amber-400 to-orange-500" };
  return (
    <>
      <section className="relative -mx-4 overflow-hidden bg-ink px-4 pb-28 pt-16 text-white sm:-mx-6 sm:px-6 lg:rounded-b-[2rem]">
        <div aria-hidden className="absolute -right-24 -top-32 h-[28rem] w-[28rem] rounded-full bg-teal-400/20 blur-3xl" />
        <div aria-hidden className="absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />
        <div aria-hidden className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:44px_44px]" />
        <div className="relative mx-auto max-w-3xl text-center rise">
          <span className="chip bg-white/10 text-teal-200 ring-1 ring-white/15"><ShieldCheck size={12} />Odisha Energy Innovation Hackathon 2027 · Problem 6</span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-6xl">Every complaint understood <span className="bg-gradient-to-r from-teal-300 to-sky-300 bg-clip-text text-transparent">the moment it arrives.</span></h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-slate-300 sm:text-lg">SAMADHAAN AI reads a complaint's channel, time and place, and predicts what it is about, where it should go, how long it will take and whether it will miss its deadline. It puts safety calls first and turns one outage into one ticket.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/ops" className="btn-teal px-6 py-3 text-base"><Radio size={18} />Open the live ops room<ArrowRight size={18} /></Link>
            <Link to="/how" className="btn border border-white/20 px-6 py-3 text-base text-white hover:bg-white/10">See the results</Link>
          </div>
        </div>
      </section>
      <div className="relative -mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map(([I, l, v, sub, t], i) => (
          <div key={l} className="card p-5 rise" style={{ animationDelay: `${i * 70}ms` }}>
            <span className={`grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br ${tone[t]} text-white shadow`}><I size={18} /></span>
            <p className="mt-3 text-3xl font-extrabold tracking-tight text-ink">{v}</p><p className="text-sm font-medium text-slate-700">{l}</p><p className="mt-1 text-xs text-slate-500">{sub}</p>
          </div>))}
      </div>
      <section className="mt-14 grid gap-6 lg:grid-cols-3">
        {[[MessageSquareText, "Intake", "A complaint arrives by call, IVRS, app or chat. No text is needed: channel, time, place and consumer category are enough."],
          [Bot, "Decide in milliseconds", "Type and sub-type, office, expected fix time, deadline risk and a safety check, with plain reasons for each."],
          [Clock4, "Act and learn", "Officers see safety first, then the complaints about to breach. Each correction updates the model."]].map(([I, h, d], i) => (
          <div key={h} className="relative card p-6"><span className="font-mono text-xs font-semibold text-teal-600">0{i + 1}</span><I className="mt-3 text-ink" size={24} /><h3 className="mt-3 text-lg font-bold text-ink">{h}</h3><p className="mt-1.5 text-sm leading-relaxed text-slate-600">{d}</p></div>))}
      </section>
    </>
  );
}
