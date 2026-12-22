import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X, ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { api, num, hhmm, dur, TypeChip, Card, Spinner, ErrorBox, PageHead } from "../lib.jsx";
import Decision from "../components/Decision.jsx";

const VIEWS = [["queue", "Needs officer"], ["safety", "Safety"], ["breach", "Deadline risk"], ["auto", "Auto-classified"], ["done", "Decided"], ["", "All"]];

export default function Queue() {
  const [sp, setSp] = useSearchParams();
  const cluster = sp.get("cluster") || "";
  const [f, setF] = useState({ view: cluster ? "" : "queue", q: "", page: 1 });
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);
  const [types, setTypes] = useState([]);
  const [err, setErr] = useState(null);
  useEffect(() => { api.meta().then((m) => setTypes(m.types)).catch(setErr); }, []);
  useEffect(() => {
    const h = setTimeout(() => api.list({ ...f, cluster, limit: 14 }).then((l) => { setList(l); if (!sel && l.items[0]) setSel(l.items[0]); }).catch(setErr), 120);
    return () => clearTimeout(h);
  }, [f, cluster]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = list ? Math.max(1, Math.ceil(list.total / 14)) : 1;
  const refreshOne = (c) => { setSel(c); setList((l) => ({ ...l, items: l.items.map((x) => (x.complaint_id === c.complaint_id ? c : x)) })); };
  return (
    <div>
      <PageHead title="Officer queue" sub="Safety first, then the complaints most likely to miss their deadline. Accept or correct each decision; corrections teach the model." />
      <ErrorBox error={err} />
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {VIEWS.map(([k, l]) => <button key={k} onClick={() => { setF({ ...f, view: k, page: 1 }); setSel(null); }} className={`chip cursor-pointer px-3 py-1.5 text-sm ${f.view === k ? "bg-ink text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{l}</button>)}
        {cluster && <button onClick={() => setSp({})} className="chip cursor-pointer bg-amber-100 px-3 py-1.5 text-sm text-amber-900">Outage cluster · {cluster.split("@")[0]} <X size={13} /></button>}
        <div className="relative ml-auto"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input className="input w-60 pl-9" placeholder="Search complaint ID" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} /></div>
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div>
          <Card className="overflow-hidden">
            {!list ? <Spinner /> : list.items.length === 0 ? <div className="grid place-items-center py-20 text-slate-500"><Inbox size={28} /><p className="mt-2 text-sm">Nothing here. Run the Ops room replay to bring in more complaints.</p></div> : (
              <ul className="divide-y divide-slate-100">{list.items.map((c) => { const p = c.prediction; const on = sel?.complaint_id === c.complaint_id; return (
                <li key={c.complaint_id}><button onClick={() => setSel(c)} className={`grid w-full grid-cols-[6px_1fr_auto] items-center gap-3 px-4 py-3 text-left transition ${on ? "bg-teal-50/70" : "hover:bg-slate-50"}`}>
                  <span className={`h-10 rounded-full ${p.safety_level === "red" ? "bg-rose-500" : p.safety_flag ? "bg-rose-300" : p.breach_flag ? "bg-amber-400" : "bg-slate-200"}`} />
                  <span className="min-w-0"><span className="flex flex-wrap items-center gap-1.5"><span className="font-mono text-xs font-semibold text-ink">{c.complaint_id}</span><TypeChip type={p.type} /></span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500">{hhmm(c.received_at)} · {c.section_name} · {c.source}</span></span>
                  <span className="text-right text-xs"><b className="block text-ink">{Math.round(p.p_breach * 100)}%</b><span className="text-slate-400">miss risk</span></span>
                </button></li>); })}</ul>)}
          </Card>
          {list && <div className="mt-3 flex items-center justify-between text-sm text-slate-500"><span>{num(list.total)} complaints</span>
            <div className="flex items-center gap-2"><button disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })} className="btn-ghost px-2 py-1.5" aria-label="Previous"><ChevronLeft size={16} /></button><span>{f.page} / {pages}</span>
              <button disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })} className="btn-ghost px-2 py-1.5" aria-label="Next"><ChevronRight size={16} /></button></div></div>}
        </div>
        <Card className="h-fit p-6 lg:sticky lg:top-24">{sel ? <Decision key={sel.complaint_id} c={sel} types={types} onDone={refreshOne} /> : <p className="py-16 text-center text-sm text-slate-500">Select a complaint</p>}</Card>
      </div>
    </div>
  );
}
