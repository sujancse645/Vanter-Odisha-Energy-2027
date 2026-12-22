import { createContext, useContext, useState } from "react";
import { Loader2 } from "lucide-react";

// ---------- api ----------
const call = async (url, opts = {}) => {
  const r = await fetch(url, { headers: { "content-type": "application/json" }, ...opts });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Request failed (${r.status})`);
  return body;
};
export const api = {
  meta: () => call("/api/meta"), analytics: () => call("/api/analytics"), ops: () => call("/api/ops"),
  step: (n) => call(`/api/ops/step?n=${n}`, { method: "POST" }), outages: () => call("/api/outages"),
  list: (p) => call(`/api/complaints?${new URLSearchParams(Object.entries(p).filter(([, v]) => v !== "" && v != null))}`),
  get: (id) => call(`/api/complaints/${encodeURIComponent(id)}`),
  decide: (id, b) => call(`/api/complaints/${encodeURIComponent(id)}/decision`, { method: "POST", body: JSON.stringify(b) }),
  intake: (b) => call("/api/intake", { method: "POST", body: JSON.stringify(b) }),
};

// ---------- formatting ----------
export const num = (n, d = 0) => (n == null || Number.isNaN(n) ? "—" : Number(n).toLocaleString("en-IN", { maximumFractionDigits: d }));
export const pct = (x, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d)}%`);
export const dur = (h) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h.toFixed(h < 10 ? 1 : 0)} h` : `${(h / 24).toFixed(h < 240 ? 1 : 0)} days`);
export const clock = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "UTC", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
export const hhmm = (iso) => new Date(iso).toISOString().slice(11, 16);

// ---------- complaint type styling ----------
export const TYPE_STYLE = {
  "No Power Supply-Individual": { short: "No power · home", color: "#6366f1", bg: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  "No Power Supply-Area": { short: "No power · area", color: "#0ea5e9", bg: "bg-sky-50 text-sky-700 ring-sky-200" },
  "Supply Issues": { short: "Voltage issue", color: "#f59e0b", bg: "bg-amber-50 text-amber-800 ring-amber-200" },
  "Meter Management": { short: "Meter", color: "#14b8a6", bg: "bg-teal-50 text-teal-700 ring-teal-200" },
  "Billing Matters": { short: "Billing", color: "#8b5cf6", bg: "bg-violet-50 text-violet-700 ring-violet-200" },
  "Emergency": { short: "Emergency", color: "#e11d48", bg: "bg-rose-50 text-rose-700 ring-rose-200" },
  "Meter Reading": { short: "Meter reading", color: "#64748b", bg: "bg-slate-100 text-slate-700 ring-slate-200" },
};
export const TypeChip = ({ type, full }) => { const s = TYPE_STYLE[type] || TYPE_STYLE["Meter Reading"]; return <span className={`chip ring-1 ${s.bg}`}>{full ? type : s.short}</span>; };

// ---------- ui ----------
export const Card = ({ className = "", children, ...p }) => <div className={`card ${className}`} {...p}>{children}</div>;
export const Spinner = ({ label, dark }) => <div className={`flex items-center justify-center gap-2 py-16 ${dark ? "text-slate-400" : "text-slate-500"}`}><Loader2 className="animate-spin" size={18} />{label || "Loading…"}</div>;
export const ErrorBox = ({ error }) => (error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{String(error.message || error)}</div> : null);
export const Stat = ({ label, value, sub, icon: Icon, tone = "slate" }) => {
  const t = { slate: "bg-slate-100 text-slate-700", teal: "bg-teal-100 text-teal-700", rose: "bg-rose-100 text-rose-700", amber: "bg-amber-100 text-amber-800", sky: "bg-sky-100 text-sky-700" }[tone];
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>{Icon && <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${t}`}><Icon size={16} /></span>}</div>
      <p className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{value}</p>{sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </Card>
  );
};
export const ChartTip = ({ active, payload, label, fmt = (v) => num(v) }) => (active && payload?.length ? (
  <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
    <p className="mb-1 font-semibold text-ink">{label}</p>
    {payload.map((p) => <p key={p.dataKey} className="flex items-center gap-2 text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: p.color || p.fill }} />{p.name}: <b className="text-ink">{fmt(p.value, p)}</b></p>)}
  </div>) : null);
export const legendFmt = (v) => <span style={{ color: "#475569" }}>{v}</span>;
export const PageHead = ({ title, sub, right }) => (
  <div className="flex flex-wrap items-end justify-between gap-4 pt-8"><div><h1 className="text-3xl font-extrabold tracking-tight text-ink">{title}</h1>{sub && <p className="mt-1 max-w-3xl text-slate-600">{sub}</p>}</div>{right}</div>
);

// ---------- i18n (English / Odia) ----------
const S = {
  en: { brand: "SAMADHAAN AI", tag: "Grievance intelligence for Odisha", ops: "Ops room", queue: "Officer queue", intake: "New complaint", insights: "Insights", model: "How it works", lang: "ଓଡ଼ିଆ" },
  or: { brand: "ସମାଧାନ AI", tag: "ଓଡ଼ିଶା ପାଇଁ ଅଭିଯୋଗ ବୁଦ୍ଧିମତ୍ତା", ops: "ଅପରେସନ୍ ରୁମ୍", queue: "ଅଧିକାରୀ ତାଲିକା", intake: "ନୂଆ ଅଭିଯୋଗ", insights: "ବିଶ୍ଳେଷଣ", model: "ଏହା କିପରି କାମ କରେ", lang: "English" },
};
const Ctx = createContext(null);
export function LangProvider({ children }) {
  const [lang, setLang] = useState(() => { try { return localStorage.getItem("lang6") || "en"; } catch { return "en"; } });
  const toggle = () => { const n = lang === "en" ? "or" : "en"; setLang(n); try { localStorage.setItem("lang6", n); } catch { /* ignore */ } };
  return <Ctx.Provider value={{ lang, toggle, t: (k) => S[lang][k] ?? S.en[k] ?? k }}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);
