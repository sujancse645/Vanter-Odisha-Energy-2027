import { useEffect, useState } from "react";
import { Send, PhoneCall } from "lucide-react";
import { api, Card, ErrorBox, PageHead, clock } from "../lib.jsx";
import Decision from "../components/Decision.jsx";

export default function Intake() {
  const [meta, setMeta] = useState(null);
  const [form, setForm] = useState({ source: "Call Centre", section_name: "", category: "DOM_OTH", segment_rural_urban: "" });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(null);
  useEffect(() => {
    api.meta().then((m) => { setMeta(m); setForm((f) => ({ ...f, section_name: m.sections[0] })); }).catch(setErr);
    api.ops().then((o) => setNow(o.clock)).catch(() => {});
  }, []);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const b = { ...form }; if (!b.segment_rural_urban) delete b.segment_rural_urban; setRes(await api.intake(b)); } catch (x) { setErr(x); } finally { setBusy(false); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div>
      <PageHead title="New complaint" sub="Register a complaint the way a call-centre agent would. The model scores it against everything else arriving in that section right now." />
      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_1fr]">
        <Card className="h-fit p-6">
          <form onSubmit={submit} className="space-y-4">
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600"><PhoneCall size={14} />Replay clock: <b>{now ? clock(now) : "…"}</b></p>
            <label className="label">Channel<select className="input mt-1.5" value={form.source} onChange={set("source")}>{meta?.sources.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Section<select className="input mt-1.5" value={form.section_name} onChange={set("section_name")}>{meta?.sections.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Consumer category<select className="input mt-1.5" value={form.category} onChange={set("category")}>{meta?.categories.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="label">Area<select className="input mt-1.5" value={form.segment_rural_urban} onChange={set("segment_rural_urban")}><option value="">As recorded for the section</option><option>RURAL</option><option>URBAN</option></select></label>
            <button disabled={busy || !meta} className="btn-teal w-full py-3"><Send size={16} />{busy ? "Scoring…" : "Register and score"}</button>
            <ErrorBox error={err} />
          </form>
        </Card>
        <Card className="p-6">{res ? <div className="rise"><Decision c={res} types={meta.types} onDone={setRes} /></div> : (
          <div className="grid min-h-[380px] place-items-center text-center text-slate-500"><div><PhoneCall className="mx-auto" size={30} /><p className="mt-3 font-semibold text-ink">No complaint yet</p><p className="mt-1 text-sm">Pick a channel and section, then register. Try a section with an active outage in the Ops room.</p></div></div>)}</Card>
      </div>
    </div>
  );
}
