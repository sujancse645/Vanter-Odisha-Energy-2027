// Live intake stream: burst counts, gaps, priors and outage clusters, computed exactly like ml/features.py.
const W = { "15m": 900, "1h": 3600, "3h": 10800, "24h": 86400 };
const LEVELS = [["sec", "section_name"], ["sub", "sub_division_name"], ["div", "division_name"]];
const CAP = 7 * 86400;

export function toEpoch(date, time) {
  const d = String(date).slice(0, 10);
  return Math.floor(Date.parse(`${d}T${time || "00:00:00"}Z`) / 1000);
}

function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }

export class Stream {
  constructor(meta) {
    this.meta = meta;
    this.times = new Map(); // "lvl|key" -> sorted epoch array
    this.clusters = new Map(); // section -> {id, start, last, members:[]}
    this.priors = { all: structuredClone(meta.priors_all), recent: structuredClone(meta.priors_recent) };
    this.feedback = 0;
  }
  _arr(k) { let a = this.times.get(k); if (!a) { a = []; this.times.set(k, a); } return a; }

  // features for a complaint that has NOT yet been added
  features(c) {
    const t = toEpoch(c.complaint_date, c.complaint_time);
    const f = {};
    for (const [lvl, col] of LEVELS) {
      const a = this._arr(`${lvl}|${c[col]}`);
      for (const [n, s] of Object.entries(W)) f[`b_${lvl}_${n}`] = a.length - lowerBound(a, t - s);
      if (lvl === "sec") { const g = a.length ? Math.min(t - a[a.length - 1], CAP) : CAP; f.gap_prev_sec = Math.log1p(g / 60); }
    }
    const ss = this._arr(`ss|${c.section_name}|${c.source}`);
    f.b_secsrc_1h = ss.length - lowerBound(ss, t - 3600);
    const rate = this.meta.section_rate_per_hour[c.section_name] ?? 0.05;
    f.b_sec_1h_ratio = f.b_sec_1h / Math.max(rate, 0.05);
    f.b_sec_share_div_1h = f.b_sec_1h / (f.b_div_1h + 1);
    const [hh, mm] = String(c.complaint_time).split(":").map(Number);
    const dt = new Date(t * 1000);
    f.hour = hh + mm / 60; f.dow = (dt.getUTCDay() + 6) % 7; f.night = hh >= 22 || hh < 6 ? 1 : 0;
    const cats = this.meta.categories;
    for (const col of Object.keys(cats)) { const i = cats[col].indexOf(c[col]); f[col] = i < 0 ? NaN : i; }
    Object.assign(f, this._priorFeats(c, this.priors.all, ""), this._priorFeats(c, this.priors.recent, "r"));
    return { t, f };
  }

  _priorFeats(c, P, pre) {
    const out = {}, s = P.smoothing, g = P.global;
    const keys = { sec: c.section_name, srcseg: `${c.source}|${c.segment_rural_urban}`, srcsec: `${c.source}|${c.section_name}` };
    for (const [name, key] of Object.entries(keys)) {
      const cnt = P.counts[name][key];
      const n = cnt ? cnt.reduce((a, b) => a + b, 0) : 0;
      g.forEach((gi, i) => { out[`${pre}p_${name}_${i}`] = cnt ? (cnt[i] + gi * s) / (n + s) : gi; });
    }
    return out;
  }

  add(c, t) {
    for (const [lvl, col] of LEVELS) this._arr(`${lvl}|${c[col]}`).push(t);
    this._arr(`ss|${c.section_name}|${c.source}`).push(t);
    // outage cluster: chain while each complaint arrives within 30 min of the previous one in the section
    const cur = this.clusters.get(c.section_name);
    if (cur && t - cur.last <= 1800) { cur.last = t; cur.members.push(c.complaint_id); return cur; }
    const fresh = { id: `${c.section_name}@${t}`, section: c.section_name, sub_division: c.sub_division_name, division: c.division_name, start: t, last: t, members: [c.complaint_id] };
    this.clusters.set(c.section_name, fresh);
    return fresh;
  }

  // officer-confirmed label: update the priors live (feedback loop)
  learn(c, typeIndex) {
    for (const P of [this.priors.all, this.priors.recent]) {
      const keys = { sec: c.section_name, srcseg: `${c.source}|${c.segment_rural_urban}`, srcsec: `${c.source}|${c.section_name}` };
      for (const [name, key] of Object.entries(keys)) {
        const tab = P.counts[name]; tab[key] ||= new Array(P.global.length).fill(0); tab[key][typeIndex] += 1;
      }
    }
    this.feedback++;
  }
}
