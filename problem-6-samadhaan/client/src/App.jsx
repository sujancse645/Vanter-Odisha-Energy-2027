import { NavLink, Route, Routes, Link, useLocation } from "react-router-dom";
import { useState } from "react";
import { Languages, Menu, X, ShieldCheck } from "lucide-react";
import { useT } from "./lib.jsx";
import Home from "./pages/Home.jsx";
import Ops from "./pages/Ops.jsx";
import Queue from "./pages/Queue.jsx";
import Intake from "./pages/Intake.jsx";
import Insights from "./pages/Insights.jsx";
import Model from "./pages/Model.jsx";

export default function App() {
  const { t, toggle, lang } = useT();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const dark = loc.pathname === "/ops";
  const links = [["/ops", t("ops")], ["/queue", t("queue")], ["/intake", t("intake")], ["/insights", t("insights")], ["/how", t("model")]];
  const cls = ({ isActive }) => `rounded-lg px-3 py-2 text-sm font-medium transition ${isActive ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`;
  return (
    <div className={`min-h-screen ${dark ? "bg-[#071224]" : ""} ${lang === "or" ? "lang-or" : ""}`}>
      <header className="sticky top-0 z-30 border-b border-white/5 bg-ink/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-teal-300 to-teal-600 text-white shadow-lg shadow-teal-500/30"><ShieldCheck size={20} strokeWidth={2.4} /></span>
            <span className="leading-tight"><b className="block text-[15px] tracking-tight">{t("brand")}</b><span className="block text-[11px] text-slate-400">{t("tag")}</span></span>
          </Link>
          <nav className="ml-auto hidden items-center gap-1 lg:flex">{links.map(([to, l]) => <NavLink key={to} to={to} className={cls}>{l}</NavLink>)}</nav>
          <button onClick={toggle} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-sm font-medium text-white hover:bg-white/10 lg:ml-2" aria-label="Switch language"><Languages size={15} />{t("lang")}</button>
          <button className="text-white lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
        </div>
        {open && <nav className="flex flex-col gap-1 border-t border-white/10 px-4 py-2 lg:hidden" onClick={() => setOpen(false)}>{links.map(([to, l]) => <NavLink key={to} to={to} className={cls}>{l}</NavLink>)}</nav>}
      </header>
      <main className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <Routes>
          <Route path="/" element={<Home />} /><Route path="/ops" element={<Ops />} /><Route path="/queue" element={<Queue />} />
          <Route path="/intake" element={<Intake />} /><Route path="/insights" element={<Insights />} /><Route path="/how" element={<Model />} />
        </Routes>
      </main>
      {!dark && <footer className="border-t border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-2 px-4 py-6 text-xs text-slate-500 sm:px-6">
        <span>Team Vanter · Odisha Energy Innovation Hackathon 2027 · Problem 6</span><span>Masked utility data · runs on the DISCOM's own servers · an officer can override every decision</span></div></footer>}
    </div>
  );
}
