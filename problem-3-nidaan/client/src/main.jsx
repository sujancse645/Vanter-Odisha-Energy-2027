import React from "react"; import { createRoot } from "react-dom/client"; import { BrowserRouter, NavLink, Route, Routes, Link } from "react-router-dom"; import { Zap, Droplets, Table2, Route as R, Gavel, FlaskConical } from "lucide-react";
import "@fontsource-variable/archivo/wdth.css"; import "@fontsource/ibm-plex-mono/500.css"; import "@fontsource/noto-sans-oriya/400.css"; import "@fontsource/noto-sans-oriya/700.css"; import "./index.css";
import { Lang, useT, useGet } from "./lib.jsx"; import Overview from "./pages/Overview.jsx"; import Feeders from "./pages/Feeders.jsx"; import Patrol from "./pages/Patrol.jsx"; import Cases from "./pages/Cases.jsx"; import Evidence from "./pages/Evidence.jsx";
function App() {
  const { t, flip } = useT(), { d } = useGet("/health");
  return <div className="shell"><aside className="side"><Link to="/" className="brand"><span className="mark"><Zap size={21} fill="currentColor" /></span><span><b>NIDAAN</b><small>{t("tag")}</small></span></Link>
    <nav>{[["/", "overview", Droplets], ["/feeders", "feeders", Table2], ["/patrol", "patrol", R], ["/cases", "cases", Gavel], ["/evidence", "evidence", FlaskConical]].map(([to, k, I]) => <NavLink key={to} to={to} end><I size={18} />{t(k)}</NavLink>)}</nav><button className="lang" onClick={flip}>{t("lang")}</button></aside>
    <main className="main">{d?.demo && <p className="demo">Synthetic data: the models are trained, but every feeder and inspection shown is made up.</p>}
      <Routes><Route path="/" element={<Overview />} /><Route path="/feeders" element={<Feeders />} /><Route path="/patrol" element={<Patrol />} /><Route path="/cases" element={<Cases />} /><Route path="/evidence" element={<Evidence />} /><Route path="*" element={<h1>Page not found</h1>} /></Routes></main></div>;
}
createRoot(document.getElementById("root")).render(<React.StrictMode><BrowserRouter><Lang><App /></Lang></BrowserRouter></React.StrictMode>);
