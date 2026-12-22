"use strict";
let simMode="history", simTicket=0, sampleBills=false;
function setupSimulation() {
  meta.replay.forEach((r,i)=>$("replay-scope").add(new Option(r.circle || "All eligible homes",i)));
  $("replay-scope").onchange=renderReplay;
  all("#sim-mode button").forEach(button=>button.onclick=()=>setSimulationMode(button.value));
  $("simulation").onsubmit=e=>{e.preventDefault();runPersonal();};
  $("simulation").oninput=()=>{sampleBills=false; clearPersonal();};
  $("add-reading").onclick=()=>{addReading();sampleBills=false;clearPersonal();};
  $("has-actual").onchange=toggleReadings;
  $("sim-size").value=plan.kw;
  $("sim-demo").onclick=()=>{
    $("readings").value="245, 265, 280, 310, 290";
    $("sim-size").value=3;
    $("has-actual").checked=true;
    $("actual-rows").replaceChildren();
    for(const values of [[7,296,196,169],[8,212,225,138],[9,216,151,93]]) addReading(values);
    toggleReadings();
    sampleBills=true;
    runPersonal();
  };
}
function setSimulationMode(mode) {
  simMode=mode;
  switchButtons("sim-mode",simMode);
  $("personal").hidden=simMode!=="personal";
  $("history").hidden=$("scope-label").hidden=simMode!=="history";
  if(page==="simulate") renderSimulation();
}
function renderSimulation() {
  if(simMode==="history") return renderReplay();
  $("sim-context").textContent=home.circle+" · ₹"+num(home.rate,2)+" per unit · ₹"+num(home.credit,2)+" export credit. Edit prices, extra outages and location in Solar planner.";
  if(!$("readings").value.trim()) $("sim-size").value=plan.kw;
  clearPersonal();
}
function comparisonChart(rows, description) {
  if(!rows.length) return '<p class="hint">No month met the reporting threshold.</p>';
  const peak=Math.max(1,...rows.flatMap(m=>[m.estimate,m.measured]));
  return '<p class="copy">'+description+'</p><div class="legend"><span>Forecast</span><span class="amber">Measured</span></div>'+
    '<div class="comparison-chart">'+rows.map(m=>
      '<div class="bars-row"><b>'+months[m.month-1].slice(0,3)+'</b><div>'+
      '<div class="bar-box"><div style="width:'+ratio(m.estimate,peak)+'%"></div><span>'+num(m.estimate,1)+'</span></div>'+
      '<div class="bar-box"><div style="width:'+ratio(m.measured,peak)+'%"></div><span>'+num(m.measured,1)+'</span></div></div></div>'
    ).join("")+'</div>';
}
function benefitPanel(e) {
  if(!e) return card('<h2>Bill benefit unavailable</h2><p class="copy">Too few homes have consistent generation and export readings for this group.</p>');
  const before=e.before*home.rate, after=e.after*home.rate-e.exported*home.credit;
  const benefit=e.used*home.rate+e.exported*home.credit;
  const projected=e.expectedUse*home.rate+e.expectedExport*home.credit;
  return card('<h2>'+icon("money")+'Monthly bill comparison</h2>'+
    '<div class="trio">'+metric("Before solar",inr(before),kwh(e.before)+" imported")+
    metric("After solar",inr(after),kwh(e.after)+" imported, less credits")+
    metric("Solar benefit",inr(benefit),"At post-solar demand")+'</div>'+
    '<p class="hint">At the later demand of '+kwh(e.after+e.used)+', buying all energy from the grid would cost <b>'+inr(after+benefit)+'</b>. Solar benefit compares that cost with the after-solar charge. Seasonal use can differ from the earlier bills.</p>'+
    pairs([["Expected benefit from pre-solar usage",inr(projected)],["Benefit using measured flows",inr(benefit)],
           ["Difference from forecast",inr(benefit-projected)]])+
    '<p class="hint">Flat rate ₹'+num(home.rate,2)+' per kWh · export credit ₹'+num(home.credit,2)+' per kWh. Energy charges only, averaged over '+e.rows+' comparable '+(e.rows===1 ? 'month' : 'months')+'.</p>');
}
function renderReplay() {
  const r=meta.replay[+$("replay-scope").value];
  if(!r) {
    $("history").innerHTML=card('<h2>Insufficient paired history</h2><p class="copy">Use My bills to test your own scenario.</p>');
    return;
  }
  const monthly=r.monthly;
  const summary='<div class="card replay-head"><div><div class="replay-label">Held-out validation</div><h2>'+r.homes+
    ' homes · '+r.rows+' household-months</h2><p>Each household has at least three pre-solar months and two post-installation months.</p></div>'+
    '<div class="replay-numbers"><div><strong>'+num(r.mae,2)+' <small>kWh</small></strong>Mean absolute error</div><div><strong>'+percent(r.coverage)+'</strong>Inside P10–P90</div></div></div>';
  const summaryTable=table(["Month","Homes","MAE (kWh)","In range"],monthly.map(m=>[months[m.month-1],m.homes,num(m.mae,2),percent(m.coverage)]));
  const chart=card('<h2>Predicted and recorded generation</h2>'+comparisonChart(monthly,"Average kWh per household in each posting month.")+
    '<p class="hint">We estimate output from circle, installed size and month. Later readings are used only to check the forecast. Each month includes homes with available postings.</p>');
  $("history").innerHTML=summary+'<div class="sim-pair">'+chart+benefitPanel(r.energy)+'</div><div class="sim-pair">'+
    card('<h2>Monthly forecast errors</h2>'+summaryTable+'<p class="hint">The overall mean absolute error uses individual household-months. Average signed error is '+num(r.bias,2)+' kWh. '+r.within+' of '+r.rows+' readings fall inside the forecast range.</p>')+
    card('<h2>How the replay works</h2><div class="copy"><p><b>Before.</b> We use median monthly grid imports at least 30 days before the first meter installation as a reference for demand.</p>'+
    '<p><b>After.</b> The model forecasts eligible months at least 30 days after both meters were installed, using the actual installed capacity. Measured generation is the comparison target.</p>'+
    '<p><b>Bill comparison.</b> Only periods with consistent generation and export enter the bill comparison.'+
    (r.energy ? ' This leaves '+r.energy.rows+' records for '+r.energy.homes+' homes.' : "")+
    ' No additional outage adjustment is applied to this historical check.</p><p>Groups below 10 households are omitted. Overall figures include all eligible records, even when a monthly breakdown is suppressed.</p></div>')+'</div>';
}
function toggleReadings() {
  const use=$("has-actual").checked;
  $("post-inputs").hidden=!use;
  if(use && !$("actual-rows").children.length) addReading();
  all("input, select, button",$("post-inputs")).forEach(el=>el.disabled=!use);
}
function addReading(values) {
  const holder=$("actual-rows");
  if(holder.children.length>=12) return;
  const selected=all("select",holder).map(x=>+x.value);
  const available=[...meta.months,...Array.from({length:12},(_,i)=>i+1)].find(m=>!selected.includes(m));
  const row=document.createElement("div");
  row.className="reading";
  row.innerHTML='<div class="row"><select aria-label="Bill month">'+months.map((m,i)=>'<option value="'+(i+1)+'">'+m+'</option>').join("")+
    '</select><button type="button" class="icon-button" aria-label="Remove month">'+icon("close")+'</button></div><div class="triple">'+
    ["Solar","Import","Export"].map(name=>'<label>'+name+'<input type="number" min="0" max="100000" step="any" required placeholder="kWh" aria-label="'+name+' kWh"></label>').join("")+'</div>';
  row.querySelector("select").value=values ? values[0] : available;
  if(values) all("input",row).forEach((el,i)=>el.value=values[i+1]);
  row.querySelector("button").onclick=()=>{
    row.remove();
    if(!holder.children.length) {
      $("has-actual").checked=false;
      toggleReadings();
    }
    $("add-reading").hidden=false;
    sampleBills=false;
    clearPersonal();
  };
  holder.append(row);
  $("add-reading").hidden=holder.children.length>=12;
}
function clearPersonal() {
  simTicket++;
  $("sim-error").hidden=true;
  $("my-result").innerHTML=card('<h2>What would change with solar?</h2><p class="copy">Enter past usage to estimate monthly output and energy charges. Add measured solar bills to check the estimates. The original readings stay in this browser tab. Only the median demand and plan assumptions reach the local model.</p><p class="hint">Use “Try example bills” to explore a synthetic three-month comparison.</p>');
}
async function runPersonal() {
  const ticket=++simTicket;
  $("sim-error").hidden=true;
  try {
    const pre=$("readings").value.trim().split(/[,\s]+/).filter(Boolean).map(Number).sort((a,b)=>a-b);
    if(pre.length<3 || pre.length>12 || pre.some(n=>!Number.isFinite(n)||n<0||n>5000)) {
      throw Error("Enter 3 to 12 monthly values from 0 to 5,000 kWh.");
    }
    const demand=(pre[Math.floor(pre.length/2)]+pre[Math.floor((pre.length-1)/2)])/2;
    if(demand<10) throw Error("Median monthly demand must be at least 10 kWh.");
    const after=$("has-actual").checked ? all(".reading",$("actual-rows")).map(row=>{
      const [gen,imp,exp]=all("input",row).map(el=>el.valueAsNumber);
      if(![gen,imp,exp].every(Number.isFinite) || exp>gen) throw Error("Complete each row. Export cannot exceed solar generation for this calculation.");
      return {month:+row.querySelector("select").value,measured:gen,imported:imp,exported:exp};
    }).sort((a,b)=>a.month-b.month) : [];
    if(new Set(after.map(m=>m.month)).size!==after.length) throw Error("Use each month only once.");
    const simHome={...home,demand,size:+$("sim-size").value};
    const p=await api("plan",simHome);
    if(ticket!==simTicket) return;
    const summary=card('<div class="row"><h2>'+kw(p.kw)+' · '+esc(home.circle)+'</h2>'+
      badge(sampleBills ? "Example readings" : "Your scenario","neutral")+'</div>'+
      '<div class="trio">'+metric("Median before solar",kwh(demand),pre.length+" input months")+
      metric("Forecast output",kwh(p.generation[1]/12),"Monthly average")+
      metric("Forecast benefit",inr(p.savings[1]/12),"Monthly average")+'</div>'+
      '<p class="hint">Annual output uses projections for months with insufficient data. This scenario includes '+num(home.downtime,1)+' extra outage hours per month.</p>'+
      (flags(p) ? '<p class="alert more">'+flags(p)+'</p>' : "")+
      '<button class="text-link more" id="use-history">Use demand in solar planner '+icon("arrow")+'</button>');
    let body;
    if(!after.length) {
      const charge=demand*home.rate;
      body=card('<h2>Estimated energy charges</h2>'+pairs([["Monthly charge before",inr(charge)],["Average charge after",inr(charge-p.savings[1]/12)],["Annual solar benefit",inr(p.savings[1])]])+
        table(["Month","Basis","Solar kWh","Bill after"],p.months.map(m=>[months[m.month-1],basis(m.source),num(m.generation[1]),inr(charge-m.savings[1])]))+
        '<p class="hint">A negative value indicates a modelled net energy credit. Fixed charges, tiers and settlement restrictions are excluded.</p>');
    } else {
      const rows=after.map(m=>{
        const f=p.months[m.month-1];
        return {...m,estimate:f.generation[1],predUse:f.direct,predExport:f.export,source:f.source,
          inside:m.measured>=f.generation[0] && m.measured<=f.generation[2]};
      });
      const average=fn=>rows.reduce((sum,m)=>sum+fn(m),0)/rows.length;
      const mae=average(m=>Math.abs(m.measured-m.estimate));
      body=card('<div class="row"><h2>Forecast check</h2>'+badge(num(mae,1)+" kWh mean absolute error","neutral")+'</div>'+
        comparisonChart(rows,rows.filter(m=>m.inside).length+" of "+rows.length+" monthly readings are within the forecast range. Values in kWh.")+
        table(["Month","Basis","Actual − forecast","Range"], rows.map(m=>[months[m.month-1],basis(m.source),num(m.measured-m.estimate,1)+" kWh",m.inside ? "Inside" : "Outside"])))+
        benefitPanel({rows:rows.length,before:demand,after:average(m=>m.imported),used:average(m=>m.measured-m.exported),
          exported:average(m=>m.exported), expectedUse:average(m=>m.predUse),expectedExport:average(m=>m.predExport)});
    }
    $("my-result").innerHTML=summary+body;
    $("use-history").onclick=()=>{
      one("inputs","demand").value=demand;
      range(); update(); location.hash="planner";
    };
  } catch(error) {
    if(ticket!==simTicket) return;
    $("sim-error").textContent=error.message;
    $("sim-error").hidden=false;
  }
}
