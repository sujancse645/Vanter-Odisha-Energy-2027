"use strict";
const $ = id => document.getElementById(id);
const one = (id, name) => $(id).elements.namedItem(name);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const months = "January February March April May June July August September October November December".split(" ");
const num = (n, digits = 0) => Number(n).toLocaleString("en-IN", {maximumFractionDigits: digits});
const inr = n => (n < -.49 ? "−" : "") + "₹" + num(Math.abs(n));
const kwh = n => num(n) + " kWh";
const kw = n => num(n, 2) + " kW";
const band = (v, format) => format(v[0]) + " – " + format(v[2]);
const years = n => n === null ? "No payback" : num(n, 1) + " years";
const esc = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const icons = {
  help: '<circle cx="12" cy="12" r="9.2"/><path d="M9.4 9a2.7 2.7 0 1 1 4.3 2.2c-1 .7-1.7 1-1.7 2.5M12 17h.01"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-7h6v7"/>',
  pin: '<path d="M20 10q0 4-8 12-8-8-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
  wallet: '<path d="M20 8V6H4a2 2 0 0 1 1-3h12v3M3 5v14a2 2 0 0 0 2 2h15v-5M21 10h-5a3 3 0 0 0 0 6h5zM16 13h.1"/>',
  sliders: '<path d="M4 7h4m4 0h8M4 17h9m4 0h3"/><circle cx="10" cy="7" r="2.3"/><circle cx="15" cy="17" r="2.3"/>',
  arrow: '<path d="M4 12h16m-7-6 6 6-6 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2.3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.2"/>',
  file: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h6"/>',
  zap: '<path d="m13 2-9 12h7l-1 8 10-13h-8z"/>',
  grid: '<path d="M9 3h6l3 18H6zM4 8h16M2 13h20M8 13l9 8m-1-8-9 8M9 8l7 5m-1-5-7 5"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  money:'<circle cx="12" cy="12" r="9.7"/><path d="M9 7h6m-6 3h6m-4-3c4 0 4 6-2 6l5 4"/>',
  time:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  print:'<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1"/>'
};
const icon = name => '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
all("[data-icon]").forEach(el => el.innerHTML = icon(el.dataset.icon));
const metric = (name, big, detail="", symbol="") => '<div class="metric"><div class="name">' + (symbol ? icon(symbol) : "") + name + '</div><strong>' + big + '</strong>' + (detail ? "<small>" + detail + "</small>" : "") + '</div>';
const badge = (text, style="") => '<span class="badge ' + style + '">' + text + "</span>";
const pairs = items => "<dl>" + items.map(([key, value])=>"<div><dt>"+key+"</dt><dd>"+value+"</dd></div>").join("") + "</dl>";
const note = text => '<div class="hint-line">'+icon("info")+"<span>"+text+"</span></div>";
const card = html => '<article class="card pad">'+html+"</article>";
const table = (titles, rows) => '<div class="table-scroll"><table><thead><tr>' + titles.map(x=>"<th>"+x+"</th>").join("") + "</tr></thead><tbody>" + rows.map(r=>"<tr>"+r.map(x=>"<td>"+x+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>";
const textError = e => { $("error").textContent = e.message; $("error").hidden = false; };
const clearError = () => { $("error").hidden = true; };
const description = {
  simulate: ["Before & after simulator", "Compare a pre-solar estimate with generation and grid use after installation."],
  planner: ["Rooftop solar planner", "Estimates use local bill data. Edit the example rates and costs for your home."],
  check: ["SatyaCheck", "Compare a vendor promise or an installed system with your plan."],
  grid: ["Grid review", "Test how extra outages and transformer limits affect this system."],
  results: ["Model results", "Explore held-out validation and try a single bill prediction."]
};
let meta, home, plan, saved, timer, pending = 0, quoteId = 0;
let checkMode = "vendor", chartMode = "energy";
let page = "planner";
const getCheck = () => saved || {home, plan};
const basis = source => ({local:"Circle estimate", pooled:"Pooled estimate", projected:"Projected month"})[source];
const formValues = id => Object.fromEntries([...new FormData($(id))].map(([k,v]) => [k, k==="circle" ? v : v==="" ? null : Number(v)]));
function setFields(id, data) {
  for (const key of Object.keys(data)) {
    const el = one(id, key);
    if (el) el.value = data[key] ?? "";
  }
}
function switchButtons(id, active) {
  all("button",$(id)).forEach(b => b.setAttribute("aria-pressed",String(b.value===active)));
}
async function api(endpoint, payload) {
  let r;
  try {
    r = await fetch("/api/"+endpoint, payload ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)} : {});
  } catch {
    throw Error("Cannot reach the local model. Restart the server and refresh this page.");
  }
  if(!r.ok){
    const why = await r.json().catch(()=>({}));
    throw Error(typeof why.detail==="string" ? why.detail : "Check your input values and try again.");
  }
  return r.json();
}
function openModal(title, body) {
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = body;
  $("dialog").showModal();
}
$("close").onclick = () => $("dialog").close();
$("dialog").addEventListener("click", e => {
  if(e.target === $("dialog") && !e.target.matches(":hover")) $("dialog").close();
});
function range() {
  const s = $("demand-slider");
  s.value = one("inputs","demand").value;
  s.style.setProperty("--pos",(s.value-10)/9.9+"%");
}
function populate(data) {
  setFields("inputs", data);
  setFields("grid-inputs", data);
  range();
}
function route() {
  const hash = location.hash.slice(1);
  page = Object.hasOwn(description,hash) ? hash : "planner";
  $("page-title").textContent = description[page][0];
  $("subtitle").textContent = description[page][1];
  all("nav a").forEach(a => a.hash==="#"+page ? a.setAttribute("aria-current","page") : a.removeAttribute("aria-current"));
  all(".page").forEach(el => el.hidden = el.id!==page);
  $("reset").hidden = page!=="planner";
  $("save").hidden = page==="results" || page==="simulate";
  if(page==="simulate") renderSimulation();
  if(page==="check") renderCheck();
  if(page==="results" && !$("inference").innerHTML) infer();
  if(page==="planner") chart();
  window.scrollTo(0,0);
}
function markBusy(flag) {
  $("save").disabled = $("compare").disabled = flag;
  $("summary").setAttribute("aria-busy",String(flag));
  all("#insights button").forEach(b=>b.disabled=flag);
}
async function update() {
  const id = ++pending;
  clearTimeout(timer);
  if(!$("inputs").checkValidity() || !$("grid-inputs").checkValidity()) {
    markBusy(true);
    textError(Error("Please check the highlighted fields. Results show the last valid inputs."));
    return;
  }
  const next = {...formValues("inputs"), ...formValues("grid-inputs")};
  markBusy(true);
  try {
    const response = await api("plan",next);
    if(id!==pending) return;
    home = next;
    plan = response;
    clearError();
    renderPlan();
    renderInsights();
    renderGrid();
    if(page==="simulate") renderSimulation();
    if(page==="check" && !saved) renderCheck();
    markBusy(false);
  } catch(e) { if(id===pending) textError(e); }
}
function edited(e) {
  if(e.target.id==="demand-slider") one("inputs","demand").value = e.target.value;
  if(e.target.name==="downtime") {
    const target = e.currentTarget.id==="inputs" ? "grid-inputs" : "inputs";
    one(target,"downtime").value = e.target.value;
  }
  range();
  pending++;
  markBusy(true);
  clearTimeout(timer);
  timer = setTimeout(update,175);
}
function flags(p) {
  const items = [];
  if (!p.grid.roof_ok) items.push("This size needs "+num(p.grid.area)+" sq ft of usable roof.");
  if (!p.grid.load_ok) items.push("This size exceeds the entered sanctioned load.");
  if (p.grid.dt_ok===false) items.push("The transformer screen flags a capacity shortfall.");
  if (p.recommended===null) items.push("No size fits the current inputs and production scenario. The displayed size is for comparison only.");
  return items.join(" ");
}
function renderPlan() {
  const f = plan.finance;
  const g = plan.generation;
  const s = plan.savings;
  $("advice").innerHTML = icon("sun") + (home.size!==null ? "Selected system" : plan.recommended ? "Recommended system" : "Comparison only");
  $("size-value").innerHTML = num(plan.kw,2)+" <span>kW</span>";
  $("coverage").innerHTML = "Output equals <b>"+num(plan.coverage)+"%</b> of annual use.";
  $("numbers").innerHTML =
    metric("Annual savings",inr(s[1]),band(s,inr),"money")+
    metric("Annual generation",num(g[1])+" <small>kWh</small>",band(g,num)+" kWh","zap")+
    metric("Simple payback",f.payback===null ? "—" : num(f.payback,1)+" <small>years</small>",inr(f.net)+" net cost","time");
  $("flags").hidden = !flags(plan);
  $("flags").textContent = flags(plan);
  $("finance-panel").innerHTML = '<div class="row"><h2>'+icon("wallet")+'Loan fit</h2>'+
    (f.principal===0 ? badge("No borrowing","neutral") : f.margin>=0 ? badge("Lower savings cover EMI") : badge("Possible shortfall","warn"))+
    '</div><div class="trio">'+metric("Monthly EMI",inr(f.emi),inr(f.principal)+" financed")+
    metric("Lower savings / month",inr(s[0]/12),"Annual low case ÷ 12")+
    metric("After EMI / month",inr(f.margin),"Lower savings less EMI")+
    '</div><div class="copy">Upfront payment <b>'+inr(f.upfront)+'</b> · Total interest <b>'+inr(f.total_interest)+'</b> · '+home.years+' years at '+num(home.interest,2)+'%<br><button class="text-link" id="edit-finance">Edit loan assumptions '+icon("arrow")+"</button></div>";
  $("edit-finance").onclick = () => {
    $("financing").open = true;
    one("inputs","finance").focus();
    $("financing").scrollIntoView({block:"center"});
  };
  const area = meta.locations.find(x=>x.label===home.circle);
  $("assumptions").innerHTML = '<div class="copy"><p><b>CapacityTwin.</b> Automatic sizing picks the closest match to '+kwh(home.demand*12)+' per year, from 1 to 5 kW in half-kW steps. It allows '+num(home.area_per_kw)+' sq ft per kW and respects the entered load. Transformer checks are separate.</p>'+
    '<p><b>SolarDNA.</b> The household model learned from '+area.homes+' eligible homes in '+esc(area.label)+'. For intermediate sizes it interpolates between the 1 and 3 kW yield estimates. Above 3 kW it holds per-kW yield constant. Unsupported months use the average of supported months.</p>'+
    '<p><b>Annual savings.</b> A curve learned from bills estimates '+kwh(plan.direct)+' used at home and '+kwh(plan.export)+' exported. These earn ₹'+num(home.rate,2)+' and ₹'+num(home.credit,2)+' per kWh respectively. The generation percentage compares total output with demand, including exported units.</p>'+
    '<p><b>Uncertainty.</b> Low and high cases add up monthly P10 and P90 estimates. These sums are scenarios, without a calibrated annual probability. Actual usage, seasonality, shade, bill dates and outages can differ.</p>'+
    '<p><b>Simple payback.</b> Net cost divided by middle-case annual savings. Figures exclude fixed charges, tariff tiers, maintenance, financing interest and degradation. Enter any confirmed subsidy yourself. All financial inputs are editable examples.</p></div>';
  chart();
}
function chart() {
  const energy = chartMode==="energy";
  switchButtons("chart-mode",chartMode);
  $("legend").innerHTML = energy ? '<span>Used at home</span><span class="amber">Exported</span><span class="dash">Home demand</span>' :
    '<span>Bill reduction</span><span class="amber">Export credit</span><span class="dash">Loan EMI</span>';
  const unit = energy ? "kWh" : "₹";
  const format = energy ? kwh : inr;
  const guide = energy ? home.demand : plan.finance.emi;
  const measure = energy ? "generation" : "savings";
  const max = Math.max(1, guide,...plan.months.map(m=>m[measure][1]));
  const power = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1,1.5,2,2.5,3,4,5,6,7.5,8,9,10].find(e=>e*power>=max/4)*power;
  const top = step*4;
  const tick = n => n>=10000 ? num(n/1000,1)+"k" : num(n,2);
  const html = [0,1,2,3,4].map(i=>'<div class="tick" style="bottom:'+i*25+'%"><span>'+tick(i*step)+'</span></div>').join("");
  const data = plan.months.map((m,i)=>{
    const v = m[measure];
    const used = m.direct * (energy ? 1 : home.rate);
    const label = months[i]+", "+basis(m.source)+", "+format(v[1])+", "+band(v,format);
    return '<div class="bar" tabindex="0" role="img" aria-label="'+label+'"><div class="block" style="height:'+v[1]/top*100+'%"><div class="dark" style="height:'+(v[1] ? used/v[1]*100 : 0)+'%"></div></div><span>'+months[i].slice(0,3)+'</span></div>';
  }).join("");
  $("plot").innerHTML = '<div class="canvas">'+html+data+(guide>0 ? '<div class="guide" style="bottom:'+guide/top*100+'%"></div>' : "")+'</div><div id="tip" class="tip" hidden></div>';
  all(".bar",$("plot")).forEach((elem,i)=>{
    const show = () => {
      const m = plan.months[i], t = $("tip"), box = $("plot");
      const v = m[measure];
      t.innerHTML = "<strong>"+months[i]+" · "+format(v[1])+"</strong><br>"+basis(m.source)+"<hr>Used at home &nbsp; "+format(m.direct*(energy?1:home.rate))+"<br>Export &nbsp; "+format(m.export*(energy?1:home.credit))+"<br>Low to high &nbsp; "+band(v,format);
      t.hidden=false;
      const x=elem.getBoundingClientRect().left-box.getBoundingClientRect().left;
      t.style.left = Math.max(0,Math.min(box.offsetWidth-210, x>box.offsetWidth/2 ? x-210 : x+elem.offsetWidth))+"px";
    };
    elem.onpointerenter = elem.onfocus = elem.onclick = show;
    elem.onpointerleave = elem.onblur = () => { $("tip").hidden = true; };
  });
  const seen = meta.months.map(i=>months[i-1].slice(0,3)).join(", ");
  $("chart-info").innerHTML = note("Monthly "+unit+" estimates use bill data for "+seen+". Other months use their average.");
}
function compareSizes() {
  let body = '<p class="copy">Automatic sizing matches annual use as closely as the roof and load allow. Select a size to explore it.</p>';
  body += table(["System","kWh / yr","Savings / yr","Net cost","Fit"],plan.options.map(o=>[
    '<button data-size="'+o.size+'">'+kw(o.size)+'</button>'+(o.size===plan.recommended ? " ✓" : ""), num(o.kwh),inr(o.savings),inr(o.cost),o.fits ? "Fits" : "Over limit"
  ]));
  body += '<p class="hint">✓ Recommended · Check transformer capacity separately. Over-limit sizes are for comparison.</p><div class="actions"><button class="btn primary" data-size="">Use automatic sizing</button></div>';
  openModal("Compare system sizes",body);
  const rows = all("tbody tr",$("dialog"));
  rows[plan.options.findIndex(o=>o.size===plan.kw)]?.classList.add("selected");
  all("[data-size]",$("dialog")).forEach(b=>b.onclick=()=>{
    one("inputs","size").value=b.dataset.size;
    $("dialog").close();
    update();
  });
}
function renderGrid() {
  const g = plan.grid;
  const known = g.limit!==null;
  const result = known ? (g.dt_ok ? badge("Within scenario limit") : badge("Review capacity","warn")) : badge("Rating needed","neutral");
  $("grid-results").innerHTML = card('<div class="row"><h2>'+icon("grid")+'Transformer headroom</h2>'+result+'</div>'+
    '<p class="copy">'+esc(home.circle)+' · '+kw(plan.kw)+' proposed system</p>'+
    pairs([["Roof requirement",num(g.area)+" sq ft · "+(g.roof_ok ? "Fits" : "Over limit")],
      ["Sanctioned load",kw(home.load)+" · "+(g.load_ok ? "Fits" : "Over limit")],
      ["Screening limit",known ? kw(g.limit) : "Unknown"],
      ["Available before installation",known ? kw(g.free) : "Unknown"],
      ["Remaining after installation",known ? kw(g.remaining) : "Unknown"]])+
      '<p class="hint">Illustrative limit = rating × power factor × screening percentage. The screen subtracts connected solar and the proposed system. Utility review is still required.</p>')+
    card('<div class="row"><h2>'+icon("zap")+'GridShadow</h2>'+badge("Outage scenario","neutral")+'</div>'+
      '<div class="trio">'+metric("Generation lost / yr",kwh(plan.lost))+metric("Savings lost / yr",inr(plan.lost_value))+metric("Savings after outages",inr(plan.savings[1]))+'</div>'+
      '<p class="copy">The plan assumes '+num(home.downtime,2)+' extra hours of daylight outage each month. It reduces output uniformly across 360 assumed daylight hours. The bills already reflect historical conditions, so only enter additional disruptions.</p>'+
      '<p class="copy">Feeder events and transformer ratings are absent from the bills. This screen cannot identify an outage cause or establish whether a battery or hybrid inverter would pay for itself.</p>');
}
function compareBand(label, vals, input, format) {
  const [lo,mid,hi] = vals;
  const sign = input>hi ? 1 : input<lo ? -1 : 0;
  const tag = sign>0 ? "Above range" : sign<0 ? "Below range" : "Within range";
  const cap = Math.max(hi,input,1)*1.07;
  return '<div class="band"><div class="row"><h3>'+label+' · '+format(input)+'</h3>'+badge(tag,sign ? "warn" : "")+'</div>'+
    '<div class="scale"><div style="left:'+lo/cap*100+'%;width:'+Math.max(.2,(hi-lo)/cap*100)+'%"></div><b class="'+(sign ? "outside" : "")+'" style="left:'+input/cap*100+'%"></b></div>'+
    '<p class="hint">Expected '+band(vals,format)+' · Middle estimate '+format(mid)+'</p></div>';
}
function renderCheck() {
  const {home:h,plan:p} = getCheck();
  $("check-context").textContent = h.circle+" · "+kw(p.kw)+" · "+kwh(h.demand)+" monthly use";
  $("check-source").textContent = saved ? "Saved plan from "+saved.date+". Your live planner is unchanged." : "Using the live planner settings. Adjust these in Solar planner.";
  $("current").hidden = !saved;
  $("vendor").hidden = checkMode!=="vendor";
  $("actual").hidden = checkMode!=="actual";
  switchButtons("check-mode",checkMode);
  if(checkMode==="vendor") quote();
  else actual();
}
async function quote() {
  const id = ++quoteId;
  if(!$("vendor").checkValidity()) return;
  const {home:h} = getCheck();
  const v = formValues("vendor");
  try {
    const {plan:p,decoder} = await api("quote",{home:{...h,size:v.size},generation:v.generation,savings:v.savings});
    if (id!==quoteId || checkMode!=="vendor") return;
    const cost = Math.max(0,v.price-h.support);
    const ask = v.generation>p.generation[2] || v.savings>p.savings[2];
    $("check-result").innerHTML = decoderPanel(h,v,p,decoder) + card('<h2>'+icon("file")+"Quote comparison · "+kw(v.size)+'</h2><p class="hint">The green band shows the plan range at the quoted size. The line marks the promise.</p>'+
      compareBand("Annual generation",p.generation,v.generation,kwh)+
      compareBand("Annual savings",p.savings,v.savings,inr)+
      pairs([["Quoted cost per kW",inr(v.price/v.size)],["Quoted cost after support",inr(cost)],["Payback at estimated savings",p.savings[1]>0 ? years(cost/p.savings[1]) : "No payback"]]))+
      card('<h2>What to ask the installer</h2><p class="copy">'+(ask ? "Ask for the monthly yield calculation, shading allowance and export tariff behind the higher promise." : "Check the roof layout, outage assumptions, warranty and any credits included in the quote.")+
      ' Compare like-for-like installed costs before support. The ranges are planning scenarios.</p>'+(flags(p) ? '<p class="copy">'+flags(p)+'</p>' : "")+'<p class="hint">The comparison uses your plan settings with the quoted capacity, including the projected months.</p>');
  } catch(e) { if(id===quoteId) textError(e); }
}
function actual() {
  quoteId++;
  if(!$("actual").checkValidity()) return;
  const {home:h,plan:p} = getCheck(), a = formValues("actual");
  const m = p.months[a.month-1], valid = a.generation>=a.exported;
  const used = a.generation-a.exported;
  const savings = used*h.rate+a.exported*h.credit;
  $("check-result").innerHTML = card('<h2>'+months[a.month-1]+' performance · '+kw(p.kw)+'</h2><p class="hint">'+basis(m.source)+' · Use one full month after installation.</p>'+
    compareBand("Generation",m.generation,a.generation,kwh)+
    (valid ? compareBand("Estimated bill benefit",m.savings,savings,inr)+
      pairs([["Solar used at home",kwh(used)],["Reconstructed household demand",kwh(a.imported+used)],["Grid purchases at input rate",inr(a.imported*h.rate)]]) :
      '<div class="alert">Export exceeds measured solar generation. Verify the meter dates, units and reading period before estimating self-use or savings.</div>'))+
    card('<h2>Reading this check</h2><p class="copy">'+
      (a.generation<m.generation[0] ? "This reading falls below the plan. Verify the billing period and meter readings first. If low generation persists, ask the installer to review shade, downtime and equipment logs." : "Compare several full billing periods before drawing a conclusion. A single reading can reflect seasonal changes or an unusual billing period.")+
      '</p><p class="hint">Benefit = (generation − export) × retail rate + export × credit. Measured solar and imported units must refer to the same period.</p>');
}
function modelResults() {
  const x=meta.metrics;
  const row = (name,m) => [name, num(m.homes), num(m.rows),num(m.baseline,2),
    "<b>"+num(m.mae,2)+"</b>", m.gain!==null ? '<span class="'+(m.gain>0?"good":"")+'">'+num(m.gain,1)+"%</span>" : "—",
    "coverage" in m ? num(m.coverage,1)+"%" : "—"];
  const rows = [row("Generation · all bills",x.bill)];
  if(x.exporting) rows.push(row("Generation · exporting bills",x.exporting));
  rows.push(row("Generation · household months",x.buyer), row("Utility gross field",x.gross),row("Meter balance vs gross field",x.balance));
  $("validation").innerHTML = '<div class="row"><h2>Validation on unseen consumers</h2>'+badge(num(x.bill.homes)+" held-out consumers","neutral")+'</div>'+
    '<p class="copy">Lower mean absolute error (MAE) is better. Coverage measures how often the recorded generation fell between the model’s P10 and P90 estimates.</p>'+
    table(["Prediction","Consumers","Records","Baseline MAE","Model MAE","Error reduction","Coverage"],rows)+
    '<p class="hint">All errors in kWh. The baseline multiplies installed capacity by the training median yield for that circle and month. Missing capacities use the training median. The gross baseline adds net imports to estimated generation.</p>'+
    '<details><summary>'+icon("info")+'Training and limitations</summary><div class="copy"><p>The supplied training set contains '+num(x.train_rows)+' bills from '+x.train_homes+' consumers. CatBoost fits on '+meta.fit_homes+' consumers. A separate '+meta.calibration_homes+' calibrate the intervals. The validation consumers are disjoint. Test labels are withheld.</p>'+
    '<p>The bill model uses import, export, installation dates, load and calendar features. Many pre-installation rows have zero generation. The exporting subset shows performance when solar is more likely to be operating.</p>'+
    '<p>The household model uses circle, month and capacity, without future import or export. It learns from '+meta.buyer_homes+' domestic consumers with positive recorded capacity between 0.5 and 10 kW and postings at least 30 days after installation. Multiple eligible postings are added within each month.</p>'+
    '<p>Billing gross and reconstructed use can differ substantially. The gross model predicts the utility field independently. Meter balance uses import − export + estimated generation, floored at zero. The dataset cannot establish true household demand, future savings or adoption likelihood.</p></div></details>';
  $("breakdown").innerHTML = '<div class="row"><h2>Validation groups</h2><div class="group-controls"><select aria-label="Prediction path" id="path"><option value="bill">Bill model</option><option value="buyer">Household</option></select><select aria-label="Group by" id="group"><option value="circle">Circle</option><option value="capacity">Capacity</option></select></div></div><div id="detail-table"></div><p class="hint">Groups below 10 consumers are hidden. MAE in kWh.</p>';
  function show() {
    const group=x.groups[$("path").value][$("group").value];
    $("detail-table").innerHTML = table(["Group","Consumers","Baseline","Model","Coverage"],
      group.map(g=>[esc(g.label),g.homes,num(g.baseline,2),"<b>"+num(g.mae,2)+"</b>",num(g.coverage,1)+"%"]));
  }
  $("path").onchange = $("group").onchange = show;
  show();
}
async function infer() {
  try {
    const r=await api("estimate",formValues("bill"));
    $("inference").innerHTML = '<div class="row"><h2>Estimated generation</h2>'+badge("CatBoost · bill model")+'</div>'+
      '<div class="trio">'+metric("P10",kwh(r.generation[0]))+metric("Median",kwh(r.generation[1]))+metric("P90",kwh(r.generation[2]))+'</div>'+
      pairs([["Meter-balance consumption",kwh(r.balance)],["Estimated utility gross field",kwh(r.gross)]])+
      (r.inconsistent ? '<div class="alert">Estimated generation is below export. Verify that readings cover the same period.</div>' : "")+
      '<div class="hint">This example assumes a single-phase household, equal billed and sanctioned load, both meters installed together and posting on day 25. The batch script uses the actual features for each bill.</div>';
  } catch(e) { textError(e); }
}
function saveDialog() {
  const {home:h,plan:p} = page==="check" ? getCheck() : {home,plan};
  const date = page==="check" && saved ? saved.date : new Date().toISOString().slice(0,10);
  openModal("Save your plan",'<p class="copy">'+esc(h.circle)+" · "+kw(p.kw)+" · "+inr(p.savings[1])+' estimated annual savings</p><p class="copy">Save a local plan file to reopen in SatyaCheck, or print a certificate. The file contains your assumptions and estimates. Keep it private.</p><div class="actions"><button id="json" class="btn primary">'+icon("download")+'Save plan file</button><button class="btn secondary" id="print-it">'+icon("print")+'Print / PDF</button></div>');
  $("json").onclick = ()=>{
    const file=JSON.stringify({version:"SuryaSatya-1",date,home:h,plan:p},null,2);
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([file],{type:"application/json"}));
    a.download="SuryaSatya-"+p.kw+"kW-"+date+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    $("dialog").close();
  };
  $("print-it").onclick = ()=>{
    $("dialog").close();
    $("print").innerHTML = document.querySelector(".brand").outerHTML+
      '<h1>Rooftop solar estimate</h1><p>'+esc(h.circle)+" · "+date+" · "+kw(p.kw)+" · "+kwh(h.demand)+' monthly use</p>'+
      '<div class="trio">'+metric("Annual savings",inr(p.savings[1]),band(p.savings,inr))+metric("Annual generation",kwh(p.generation[1]),band(p.generation,num)+" kWh")+metric("Simple payback",years(p.finance.payback),inr(p.finance.net)+" net cost")+'</div>'+
      '<p>'+flags(p)+'</p><h2>Monthly reference for SatyaCheck</h2>'+
      table(["Month","Basis","Low kWh","Mid kWh","High kWh","Used kWh","Export kWh","Mid savings"],
        p.months.map(m=>[months[m.month-1],basis(m.source),...m.generation.map(x=>num(x)),num(m.direct),num(m.export),inr(m.savings[1])]))+
      '<h2>Costs and financing</h2><p>'+inr(h.cost)+' per kW · '+inr(p.finance.cost)+' installed · '+inr(p.finance.support)+' support · '+inr(p.finance.upfront)+' upfront.</p>'+
      '<p>'+num(h.finance,2)+'% financed at '+num(h.interest,2)+'% for '+h.years+' years. Monthly EMI '+inr(p.finance.emi)+'. Average monthly savings in the low case '+inr(p.savings[0]/12)+'.</p>'+
      '<h2>Assumptions</h2><p>Retail ₹'+num(h.rate,2)+'/kWh · Export ₹'+num(h.credit,2)+'/kWh · '+num(h.roof)+' sq ft usable at '+num(h.area_per_kw)+' sq ft/kW · '+kw(h.load)+' load · '+num(h.downtime,2)+' extra outage hours per 360 daylight hours. Transformer headroom '+(p.grid.free===null ? "unknown" : kw(p.grid.free))+".</p>"+
      '<p>CatBoost estimates use household bills from the Odisha challenge. Months without support repeat the average of supported months. Annual low and high cases sum monthly P10 and P90 estimates. Solar used directly follows a fitted consumption curve.</p>'+
      '<p>Planning scenario only. Actual savings depend on metering, weather and tariffs. Simple payback excludes interest, maintenance and degradation. Confirm costs and utility clearance separately.</p>';
    window.print();
  };
}
function validatePlan(doc) {
  // Only accept typed numeric outputs. Never treat text in a saved file as markup.
  const validBand = values => Array.isArray(values) && values.length===3 &&
    values.every(x=>Number.isFinite(x) && x>=0 && x<=1e10) && values[0]<=values[1] && values[1]<=values[2];
  const matches = (val,ref) => {
    if(typeof ref==="number") return Number.isFinite(val) && Math.abs(val)<=1e12;
    if(typeof ref==="boolean") return typeof val==="boolean";
    if(typeof ref==="string") return typeof val==="string";
    if(Array.isArray(ref)) return Array.isArray(val) && val.length===ref.length && ref.every((v,i)=>matches(val[i],v));
    if(ref===null) return val===null || typeof val==="boolean" || Number.isFinite(val);
    return val && typeof val==="object" && Object.keys(ref).every(key=>Object.hasOwn(val,key) && matches(val[key],ref[key]));
  };
  if(doc?.version!=="SuryaSatya-1" || typeof doc.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(doc.date)) return false;
  const h=doc.home, p=doc.plan;
  if(!matches(h,meta.defaults) || !meta.locations.some(loc=>loc.label===h.circle)) return false;
  if(Object.keys(h).some(k=>!Object.hasOwn(meta.defaults,k) || (k!=="circle" && h[k]!==null && !Number.isFinite(h[k])))) return false;
  // Some valid snapshots have a different null status for a transformer or payback.
  const base = structuredClone(plan);
  // Older certificates predate the live cohort and financing comparisons.
  delete base.insights;
  for(const option of base.options) { delete option.cases; delete option.emi; }
  base.recommended=base.grid.limit=base.grid.free=base.grid.remaining=base.grid.dt_ok=base.finance.payback=null;
  return matches(p,base) && p.kw>=1 && p.kw<=5 && validBand(p.generation) && validBand(p.savings) &&
    p.months.every((m,i)=>m.month===i+1 && ["local","pooled","projected"].includes(m.source) &&
      validBand(m.generation) && validBand(m.savings));
}
async function openPlan(file) {
  if(!file) return;
  try {
    if(file.size>100000) throw Error();
    const doc=JSON.parse(await file.text());
    if(!validatePlan(doc)) throw Error();
    saved=doc;
    clearError();
    renderCheck();
  } catch {
    textError(Error("The saved plan is invalid. Choose a SuryaSatya JSON file downloaded from this app."));
  }
  $("certificate").value="";
}
function help() {
  openModal("How SuryaSatya works",'<div class="copy"><h3>1. Plan your system</h3><p>Enter average monthly use before solar, roof space, sanctioned load and rates. Change example costs and financing to match your quote. The model treats recorded installed capacity as kW, an unconfirmed unit in the source.</p><h3>2. Review the assumptions</h3><p>Open Solar Twin for similar homes, Size economics to compare upgrades, and Confidence to see what supports the estimate.</p><p>Grid review tests additional daylight outages and an optional transformer limit. Month-specific household training data is available only for June to September. Other months repeat their average.</p><h3>3. Keep a reference</h3><p>Save a plan file and reopen it in SatyaCheck. Compare an offer or a complete month of generation after installation. Imported files are read locally. The local server checks plan settings, quoted generation and savings. Before &amp; after uses the median of your earlier bills. Individual readings stay in the tab.</p><p>Model results includes the separate bill prediction path. No bill uploads, account or internet connection are needed after setup.</p></div>');
}
async function boot() {
  $("save").disabled=true;
  $("reset").disabled=true;
  $("help").onclick=help;
  try {
    meta=await api("model");
    for (const id of ["bill","inputs"]) {
      for(const l of meta.locations) one(id,"circle").add(new Option(l.label,l.label));
    }
    for(const id of ["bill","actual"]) {
      months.forEach((m,i)=>one(id,"month").add(new Option(m,i+1)));
      one(id,"month").value=8;
    }
    for(let n=1;n<=5;n+=.5) one("inputs","size").add(new Option(kw(n),n));
    populate(meta.defaults);
    await update();
    if(!plan) throw Error("The model could not calculate the initial scenario. Check the local server.");
    modelResults();
    setupSimulation();
    $("health").textContent="Model ready";
    $("health").className="ok";
    $("reset").disabled=false;
    for(const id of ["inputs","grid-inputs"]) {
      $(id).onsubmit=e=>{e.preventDefault();update();};
      $(id).oninput=edited;
    }
    $("reset").onclick=()=>{populate(meta.defaults);update();};
    $("compare").onclick=compareSizes;
    $("save").onclick=saveDialog;
    $("upload").onclick=()=>$("certificate").click();
    $("certificate").onchange=e=>openPlan(e.target.files[0]);
    $("current").onclick=()=>{saved=null;clearError();renderCheck();};
    all("#chart-mode button").forEach(b=>b.onclick=()=>{chartMode=b.value;chart();});
    all("#check-mode button").forEach(b=>b.onclick=()=>{checkMode=b.value;renderCheck();});
    for(const [id,fn] of [["vendor",quote],["actual",actual],["bill",infer]]) {
      $(id).onsubmit=e=>{e.preventDefault();clearError();fn();};
      $(id).oninput=()=>{
        if(id!=="bill") quoteId++;
        $(id==="bill" ? "inference" : "check-result").innerHTML=card('<h2>Inputs changed</h2><p class="copy">Submit the updated values to see the new comparison.</p>');
      };
    }
    window.addEventListener("hashchange",route);
    route();
  } catch(e) {
    textError(e);
    $("health").textContent="Unavailable";
  } finally { $("loading").hidden=true; }
}
boot();
