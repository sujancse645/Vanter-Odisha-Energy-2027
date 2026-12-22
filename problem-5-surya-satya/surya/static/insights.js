"use strict";
// Presentation for the decision calculations returned by the local API.
function renderInsights() {
  const {twins, confidence:score, economics:eco} = plan.insights;
  const people = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2a5 5 0 0 1 5-4h4a5 5 0 0 1 5 4v2M16 5a3.5 3.5 0 0 1 0 6m2 3q4 1 4 6"/></svg>';
  const link = (id,art,title,text) => '<button id="'+id+'" type="button"><span class="tile-art">'+art+'</span><span class="tile-copy"><span>'+title+'</span><b>'+text+'</b></span>'+icon("arrow")+'</button>';
  $("insights").innerHTML = link("twins",people,"Solar Twin",twins ? twins.homes+" similar homes" : "Limited matches")+
    link("economics",icon("wallet"),"Size economics",eco.best ? kw(eco.best)+" · 15 years" : "Review costs")+
    link("confidence",gauge(score.score),"Confidence",score.feasible ? score.score+" / 100" : "Check limits");
  $("twins").onclick = showTwins;
  $("economics").onclick = showEconomics;
  $("confidence").onclick = showConfidence;
}
const gauge = score => '<span class="ring" style="--fraction:'+score+'%"></span>';
const percent = n => num(n,1)+"%";
const ratio = (n, max) => Math.min(100, Math.max(0, 100*n/Math.max(.0001,max)));
const peerScope = t => t.scope==="local" ? "Same electricity circle" : "Across electricity circles";
function meter(label,value,n,limit,style="") {
  return '<div class="e-meter"><div class="row"><span>'+label+'</span><b>'+value+'</b></div><div class="track"><span class="'+style+'" style="width:'+ratio(n,limit)+'%"></span></div></div>';
}
function showTwins() {
  const t = plan.insights.twins;
  const rules = '<p class="hint">Matches use '+num(home.demand*.75,1)+'–'+num(home.demand*1.25,1)+' kWh of median monthly demand before solar and installed capacity within 0.5 kW of '+kw(plan.kw)+'. We look in '+esc(home.circle)+' first, then pool circles if needed. At least 10 homes must match.</p>';
  if(!t) {
    openModal("Solar Twin",'<div class="callout amber"><h3>Too few comparable homes</h3><p>Fewer than 10 training households match across all circles. The planner can still show its model estimate.</p></div>'+rules);
    return;
  }
  const peak = Math.max(t.before,t.after);
  const cap = (text,values,format) => '<div><span>'+text+'</span><strong>'+format(values[1])+'</strong><small>'+band(values,format)+'</small></div>';
  openModal("Solar Twin",
    '<div class="row peer-heading"><h3>'+t.homes+' similar homes</h3>'+badge(peerScope(t),"neutral")+'</div>'+
    '<div class="e-data">'+cap("Generation / month",t.generation,kwh)+cap("Bill benefit / month",t.benefit,inr)+'</div>'+
    '<p class="hint">The middle value is the median across homes. Ranges cover the 10th to 90th percentiles of household averages over '+t.periods+' observed post-installation months in total.</p>'+
    '<div class="separate"><h3>Median monthly grid imports</h3>'+
    meter("Before installation",kwh(t.before),t.before,peak)+meter("After installation",kwh(t.after),t.after,peak,"gold")+
    '<p class="hint">Season and consumption can also change between periods.</p></div>'+
    (t.share ? '<div class="callout"><h3>'+percent(t.share[1])+' of solar output used at home</h3><p>The middle 80% of producing households used '+band(t.share,percent)+' directly. The rest was exported.</p></div>' : "")+
    rules+'<p class="hint more">Each home has at least three earlier months and two later months with consistent flows. Benefit applies your ₹'+num(home.rate,2)+' retail rate and ₹'+num(home.credit,2)+' credit per kWh to measured flows. Historical figures exclude extra outage scenarios.</p>'+
    '<div class="actions"><button class="btn primary" id="to-replay">See before &amp; after '+icon("arrow")+'</button></div>');
  $("to-replay").onclick=()=>{ $("dialog").close(); setSimulationMode("history"); location.hash="simulate"; };
}
function showConfidence() {
  const {confidence:s, twins} = plan.insights;
  const parts = s.parts;
  const reasons = [
    ["Comparable households",parts.peers,25,twins ? twins.homes+" matches. Full credit at 30 local matches. Pooled matches receive 75% of those points." : "Fewer than 10 matches. No peer evidence available."],
    ["Generation uncertainty",parts.spread,25,"Smaller ranges earn more points. The width of the low-to-high scenario is divided by twice the middle estimate and deducted proportionally."],
    ["Seasonal evidence",parts.season,20,meta.months.length+" of 12 months have trained estimates. The other months use their average."],
    ["Loan resilience",parts.loan,20,plan.finance.emi>0 ? inr(plan.savings[0]/12)+" lower monthly savings compared with "+inr(plan.finance.emi)+" EMI. Points scale up to full coverage." : "With no EMI, positive lower-case savings earn full credit."],
    ["Grid and site checks",parts.grid,10,plan.grid.dt_ok===null ? "Transformer information is missing. Add it under Grid review." : "Full points require sufficient roof space, load and transformer headroom."]
  ];
  openModal("Solar Confidence Score",
    '<div class="score-summary">'+gauge(s.score)+'<div><strong>'+s.score+' <small>/ 100 points</small></strong><p>Planning evidence and affordability</p></div></div>'+
    (s.feasible ? "" : '<div class="alert">This size fails a site or operating check. A high score cannot override that constraint.</div>')+
    '<p class="copy">This weighted checklist is an experimental decision aid. It does not measure the probability of savings or approval.</p>'+
    reasons.map(([name,n,max,why])=>meter(name,n+" / "+max,n,max,"mint")+'<p class="hint">'+why+'</p>').join("")+
    '<div class="actions"><button id="score-grid" class="btn secondary">Review grid inputs '+icon("arrow")+'</button></div>');
  $("score-grid").onclick=()=>{ $("dialog").close(); location.hash="grid"; };
}
function showEconomics() {
  let ticket=0;
  openModal("Solar Regret Minimizer",
    '<div id="value-dialog"><div class="pair"><label>Ownership period<div class="input"><select id="horizon">'+
    Array.from({length:30},(_,i)=>'<option value="'+(i+1)+'" '+(i===14 ? "selected" : "")+'>'+(i+1)+' years</option>').join("")+
    '</select></div></label><label>Annual savings<div class="input"><select id="saving-case"><option value="0">Low case</option><option value="1" selected>Middle case</option><option value="2">High case</option></select></div></label></div>'+
    '<div id="economic-results" aria-live="polite"></div></div>');
  function display(data) {
    const opts = data.rows, period = data.horizon;
    const current = opts.find(o=>o.size===plan.kw);
    const next = opts.find(o=>o.size===plan.kw+.5) || current;
    const selected = current?.eligible ? current.value : null;
    const advantage = selected!==null ? data.net-selected : null;
    const winner = data.best ? kw(data.best)+" gives the highest net benefit" : "No purchase has the best value";
    let lead = data.best ? inr(data.net)+" after "+period+" years, before financing." : "No feasible system has a positive net benefit over this period.";
    if(advantage!==null && advantage>0) lead+=" That is "+inr(advantage)+" better than "+kw(plan.kw)+".";
    if(selected===null) lead+=" The current size is outside a site limit.";
    const step=next?.step;
    const extra = step ? '<div class="separate"><div class="row"><h3>From '+kw(next.size-.5)+' to '+kw(next.size)+'</h3>'+
      badge(next.eligible ? (step.value>0 ? "Pays back in time" : step.value===0 ? "Breaks even" : "Doesn’t pay back in time") : "Over site limit",next.eligible && step.value>=0 ? "" : "warn")+
      '</div><div class="trio">'+metric("Extra cost",inr(step.cost))+metric("Extra savings / yr",inr(step.gain))+metric("Extra payback",step.payback===null ? "—" : years(step.payback))+'</div>'+
      '<p class="hint">The extra EMI is '+inr(step.emi)+' per month versus '+inr(step.gain/12)+' in extra monthly savings. The extra half-kW '+(step.value<0 ? 'reduces' : 'increases')+' net benefit by '+inr(Math.abs(step.value))+' over '+period+' years before interest.</p></div>' : "";
    $("economic-results").innerHTML = '<div class="callout '+(data.best ? "" : "amber")+'"><h3>'+winner+'</h3><p>'+lead+'</p></div>'+extra+
      table(["System","Annual savings","Net benefit","Decision"],opts.map(o=>[kw(o.size),inr(o.gain),inr(o.value),!o.eligible ? "Over limit" :
        o.size===data.best ? '<b class="good">Best value</b>' : o.size===plan.kw ? "Current" : "Eligible"]))+
      '<p class="hint">Net benefit = years × annual savings − net upfront system cost before borrowing. This simple comparison holds rates and output constant. It excludes interest, discounting, degradation and maintenance. No purchase is worth ₹0. Roof and load limits apply.'+
      (plan.grid.dt_ok===null ? ' Transformer capacity is unknown.' : ' The entered transformer limit also applies.')+'</p>'+
      (data.best && data.best!==plan.kw ? '<div class="actions"><button class="btn primary" id="choose-best">Use '+kw(data.best)+' in planner '+icon("arrow")+'</button></div>' : "");
    if($("choose-best")) $("choose-best").onclick=()=>{
      one("inputs","size").value = data.best;
      $("dialog").close(); update();
    };
  }
  async function compare() {
    const req=++ticket;
    $("economic-results").innerHTML='<p class="copy">Comparing feasible sizes…</p>';
    try {
      const data=await api("economics",{home,horizon:+$("horizon").value,case:+$("saving-case").value});
      if(req===ticket && $("economic-results")) display(data);
    } catch(e) { if(req===ticket && $("economic-results")) $("economic-results").textContent=e.message; }
  }
  $("horizon").onchange=$("saving-case").onchange=compare;
  $("dialog").addEventListener("close",()=>ticket++,{once:true});
  display(plan.insights.economics);
}

function decoderPanel(h,v,p,d) {
  const t=p.insights.twins;
  const amounts = d.possible ? badge("Fits rate limits","neutral") : badge("Outside rate limits","warn");
  const header = '<div class="row"><h2>'+icon("sliders")+'Vendor Promise Decoder</h2>'+amounts+'</div>';
  const foot = '<p class="hint">At ₹'+num(h.rate,2)+' per unit used and ₹'+num(h.credit,2)+' per unit exported, '+kwh(v.generation)+' of output can be worth '+
    (Math.abs(d.range[1]-d.range[0])<.005 ? inr(d.range[0]) : inr(d.range[0])+' to '+inr(d.range[1]))+' per year. The calculation caps direct use at annual demand. It excludes fixed charges and other incentives.</p>';
  if(!d.possible) {
    return card(header+'<div class="callout amber"><h3>The claim is '+inr(d.gap)+' outside the possible range</h3>'+
      '<p>Ask which tariff, bonus or additional benefit the offer assumes. The entered rates and annual demand cannot produce this exact savings figure.</p></div>'+foot);
  }
  if(d.share===null) {
    return card(header+'<div class="callout"><h3>Self-use cannot be inferred</h3><p>'+
      (v.generation===0 ? "The quote lists no generation." : "The import rate equals the export credit, so any split has the same value.")+'</p></div>'+foot);
  }
  const peer = t?.share;
  let body='<div class="split-number"><strong>'+percent(d.share)+'</strong><div>of the promised solar output must be used at home.<br><b>'+kwh(d.required)+'</b> per year, or '+percent(d.demandShare)+' of your annual demand.</div></div>';
  if(peer) {
    const above = d.share>peer[2], below = d.share<peer[0];
    const message = above ? "Above the middle 80% of observed shares. Ask which daytime loads or storage would support this much direct use." :
      below ? "Below the middle 80% of observed shares. Ask how much energy the installer expects you to export." :
      "Inside the middle 80% of observed shares. Check whether your daytime usage is comparable.";
    body+=meter("Required self-use",percent(d.share),d.share,100,"gold")+
      meter("Solar Twin median",percent(peer[1]),peer[1],100)+
      '<div class="callout '+(above || below ? "amber" : "")+'"><h3>'+message+'</h3><p>'+t.homes+' matched homes · '+peerScope(t)+
      '. The middle 80% of generating homes used '+band(peer,percent)+' directly during observed months. The quote covers a full year, so the periods can differ.</p></div>';
  } else {
    body+='<p class="hint more">Too few comparable producing homes for a self-use range.</p>';
  }
  return card(header+body+foot);
}
