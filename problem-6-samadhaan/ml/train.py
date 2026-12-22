"""SAMADHAAN AI training + evaluation for Problem 6.
Validation protocol (time-honest): fit Apr-Oct 2025, tune thresholds on Nov 2025, report on Dec 2025-Jan 2026 (untouched).
Final: fit Apr-Dec 2025, tune on Jan 2026, predict the hidden test (Feb-Mar 2026).
Run: DATA_DIR=path/to/statement_6 python ml/train.py   -> ml/out/ (git-ignored)"""
import json, os, time, warnings
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.metrics import roc_auc_score
from features import (load, ts, build_stream, add_priors, feature_list, TYPES, CAT_COLS, OFFICE_OF, PAST)
warnings.filterwarnings("ignore")
OUT = os.path.join(os.path.dirname(__file__), "out"); os.makedirs(OUT, exist_ok=True)
T0 = time.time()
log = lambda *a: print(f"[{time.time() - T0:6.0f}s]", *a, flush=True)

SUBTYPES = [("No Power Supply-Individual", "No Power Supply-Individual"), ("No Power Supply-Area", "No Power Supply-Area"),
            ("Supply Issues", "Low Voltage"), ("Supply Issues", "Voltage Fluctuation"), ("Supply Issues", "High Voltage"),
            ("Meter Management", "Meter Faulty"), ("Meter Management", "Meter Burnt"), ("Billing Matters", "Bill Revision"),
            ("Billing Matters", "Arrears wrong"), ("Emergency", "Fire/Accident/Hospital Electricity Issue"), ("Meter Reading", "Wrong Reading")]
SUB_TYPE_IDX = np.array([TYPES.index(t) for t, _ in SUBTYPES])
OFFICES = ["Section Office", "Meter Management Group", "Billing Group"]
TYPE_OFFICE = np.array([OFFICES.index(OFFICE_OF.get(t, "Section Office")) for t in TYPES])
EMERG = TYPES.index("Emergency")
# response-time rules (reference file): hours, (urban, rural). Emergency has no rule: assumed as fuse-off (strictest).
RULE_H = {"No Power Supply-Individual": (6, 24), "No Power Supply-Area": (12, 24), "Supply Issues": (360, 360), "Meter Management": (720, 720),
          "Billing Matters": (720, 720), "Meter Reading": (720, 720), "Emergency": (6, 24)}
RULE_NOTE = {"No Power Supply-Individual": "Normal fuse-off", "No Power Supply-Area": "Line breakdown", "Supply Issues": "Voltage beyond limit (15 days)",
             "Meter Management": "Burnt meter (30 working days)", "Billing Matters": "Bill complaint (30 days)", "Meter Reading": "Bill complaint (30 days)",
             "Emergency": "No rule in file; treated as fuse-off (assumption)"}
P_MC = dict(objective="multiclass", num_class=len(SUBTYPES), learning_rate=0.05, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.7,
            bagging_fraction=0.7, bagging_freq=1, lambda_l2=5, verbose=-1, num_threads=2, seed=7)
P_REG = dict(learning_rate=0.05, num_leaves=63, min_data_in_leaf=200, feature_fraction=0.7, bagging_fraction=0.7, bagging_freq=1,
             lambda_l2=5, verbose=-1, num_threads=2, seed=7)

tr, va, te = load("train"), load("val"), load("test")
stream = build_stream([tr, va, te])
n1, n2 = len(tr), len(tr) + len(va)
cats = {c: list(pd.Categorical(stream[c]).categories) for c in CAT_COLS}
for c in CAT_COLS: stream[c] = pd.Categorical(stream[c], categories=cats[c])
lab = pd.concat([tr, va], ignore_index=True)
lab["t0"] = ts(lab, "complaint_date", "complaint_time"); lab["t1"] = ts(lab, "completion_by_date", "completion_time")
lab["hours"] = ((lab.t1 - lab.t0).dt.total_seconds() / 3600).clip(lower=0)
urban = (lab.segment_rural_urban == "URBAN").values
lab["limit_h"] = [RULE_H[t][0] if u else RULE_H[t][1] for t, u in zip(lab.complaint_type, urban)]
lab["closed"] = lab.complaint_status != "Notification Cancelled"
lab["breach"] = ((lab.hours > lab.limit_h) & lab.closed).astype(int)
sub_key = {k: i for i, k in enumerate(SUBTYPES)}
lab["y_sub"] = [sub_key[(a, b)] for a, b in zip(lab.complaint_type, lab.complaint_sub_type)]
lab["y_type"] = lab.complaint_type.map({t: i for i, t in enumerate(TYPES)})
S = stream.iloc[:n2].reset_index(drop=True); S_te = stream.iloc[n2:].reset_index(drop=True)
log("stream + labels ready")

F = feature_list("realtime")
RP = [f"r{c}" for c in [f"p_{n}_{i}" for n in ["sec", "srcseg", "srcsec"] for i in range(len(TYPES))]]
FEATS = F + RP


def priors(df, hist, recent_from):
    a = add_priors(df, hist); b = add_priors(df, hist[hist.t0 >= recent_from]); b.columns = ["r" + c for c in b.columns]
    return pd.concat([a, b], axis=1)


def macro_recall(y, p, k):
    return float(np.mean([((p == i) & (y == i)).sum() / max((y == i).sum(), 1) for i in range(k) if (y == i).sum() > 0]))


def type_baseline(hist, df):
    pred = pd.Series(np.nan, index=df.index, dtype=object)
    for key in [["source", "section_name", "category"], ["source", "category"], ["source"]]:
        m = hist.groupby(key, observed=True).complaint_type.agg(lambda x: x.value_counts().index[0])
        pred = pred.fillna(df[key].merge(m.rename("p"), left_on=key, right_index=True, how="left").p)
    return pred.map({t: i for i, t in enumerate(TYPES)}).fillna(0).astype(int).values


def time_baseline(hist, df):
    pred = pd.Series(np.nan, index=df.index)
    for key in [["source", "section_name", "category"], ["source", "category"], ["source"]]:
        m = hist[hist.closed].groupby(key, observed=True).hours.median()
        pred = pred.fillna(df[key].merge(m.rename("p"), left_on=key, right_index=True, how="left").p)
    return pred.fillna(hist.hours.median()).values


def run(fit_m, cal_m, eval_m, final=False):
    """Fit on fit_m, tune on cal_m, evaluate/predict on eval_m. Returns models, thresholds, predictions, report."""
    recent = lab.t0[fit_m].max() - pd.Timedelta(days=92)
    hist = lab[fit_m]
    X = pd.concat([S if not final else pd.concat([S, S_te], ignore_index=True),
                   priors(lab if not final else pd.concat([lab[[c for c in te.columns]], te], ignore_index=True), hist, recent)], axis=1)
    Xf, Xc = X.loc[np.r_[fit_m, np.zeros(len(X) - len(fit_m), bool)], FEATS], X.loc[np.r_[cal_m, np.zeros(len(X) - len(cal_m), bool)], FEATS]
    Xe = X.loc[np.r_[eval_m, np.zeros(len(X) - len(eval_m), bool)], FEATS] if not final else X.iloc[n2:][FEATS]
    yf, yc = lab.y_sub.values[fit_m], lab.y_sub.values[cal_m]
    # --- type / sub-type model ---
    mc = lgb.train(P_MC, lgb.Dataset(Xf, yf), 1000, valid_sets=[lgb.Dataset(Xc, yc)], callbacks=[lgb.early_stopping(40, verbose=False)])
    log("subtype model", mc.best_iteration)
    mc = lgb.train(P_MC, lgb.Dataset(Xf, yf), mc.best_iteration)
    def type_probs(Xx):
        ps = mc.predict(Xx); pt = np.zeros((len(Xx), len(TYPES)))
        for j, ti in enumerate(SUB_TYPE_IDX): pt[:, ti] += ps[:, j]
        return ps, pt
    ps_c, pt_c = type_probs(Xc); ps_e, pt_e = type_probs(Xe)
    freq = np.bincount(lab.y_type.values[fit_m], minlength=len(TYPES)) / fit_m.sum()
    ytc = lab.y_type.values[cal_m]
    best = max([(macro_recall(ytc, (pt_c / freq ** a).argmax(1), len(TYPES)), a) for a in [0, .25, .5, .75, .9, 1.0, 1.1]])[1]
    # sub-type: best sub-type inside the chosen type
    def pick(pt, ps):
        t = (pt / freq ** best).argmax(1)
        sub = np.array([np.argmax(np.where(SUB_TYPE_IDX == ti, p, -1)) for ti, p in zip(t, ps)])
        return t, sub
    # safety: dedicated binary model for fire/accident/hospital calls; two tiers tuned on the calibration month
    ye_f, ye_c = (lab.y_type.values[fit_m] == EMERG).astype(int), (ytc == EMERG).astype(int)
    SP = dict(P_REG, objective="binary", metric="auc", learning_rate=0.03, num_leaves=15, min_data_in_leaf=100, lambda_l2=10)
    sm = lgb.train(SP, lgb.Dataset(Xf, ye_f), 1500, valid_sets=[lgb.Dataset(Xc, ye_c)], callbacks=[lgb.early_stopping(150, verbose=False)])
    sm = lgb.train(SP, lgb.Dataset(Xf, ye_f), max(sm.best_iteration, 150))
    pe_c = sm.predict(Xc); pos = np.sort(pe_c[ye_c == 1])
    thr_red = float(pos[int(0.5 * len(pos))]); thr_amber = float(pos[int(0.2 * len(pos))])
    log("safety model", sm.num_trees())
    # automation: smallest confidence threshold keeping >=95% accuracy on calibration (type) and (office)
    def auto_thr(conf, correct, target=0.95):
        order = np.argsort(-conf); acc = np.cumsum(correct[order]) / np.arange(1, len(order) + 1)
        ok = np.flatnonzero(acc >= target)
        # require a stable region: the last index where running accuracy is still >= target
        return float(conf[order][ok[-1]]) if len(ok) else 1.01
    tc_hat = pt_c.argmax(1); thr_auto_type = auto_thr(pt_c.max(1), (tc_hat == ytc).astype(float))
    po_c = np.stack([pt_c[:, TYPE_OFFICE == k].sum(1) for k in range(3)], 1); yoc = TYPE_OFFICE[ytc]
    thr_auto_office = auto_thr(po_c.max(1), (po_c.argmax(1) == yoc).astype(float))
    # --- resolution time (quantiles on log hours) and breach probability ---
    tm = fit_m & lab.closed.values
    yl = np.log1p(lab.hours.values)
    q = {}
    for a in [0.1, 0.5, 0.9]:
        q[a] = lgb.train(dict(P_REG, objective="quantile", alpha=a), lgb.Dataset(Xf[tm[fit_m]], yl[tm]), 400)
    log("time models")
    bm = lgb.train(dict(P_REG, objective="binary"), lgb.Dataset(Xf, lab.breach.values[fit_m]), 1000,
                   valid_sets=[lgb.Dataset(Xc, lab.breach.values[cal_m])], callbacks=[lgb.early_stopping(40, verbose=False)])
    bm = lgb.train(dict(P_REG, objective="binary"), lgb.Dataset(Xf, lab.breach.values[fit_m]), max(bm.best_iteration, 100))
    pb_c = bm.predict(Xc); bc = lab.breach.values[cal_m]
    # breach threshold: best F1 on calibration month
    cand = np.quantile(pb_c, np.linspace(0.05, 0.95, 91))
    f1 = [(2 * ((pb_c >= c) & (bc == 1)).sum() / max((pb_c >= c).sum() + bc.sum(), 1), c) for c in cand]
    thr_breach = float(max(f1)[1])
    log("breach model", bm.best_iteration)
    models = dict(subtype=mc, q10=q[0.1], q50=q[0.5], q90=q[0.9], breach=bm, safety=sm)
    thr = dict(prior_alpha=best, safety_red=thr_red, safety_amber=thr_amber, auto_type=thr_auto_type, auto_office=thr_auto_office, breach=thr_breach)
    t_hat, s_hat = pick(pt_e, ps_e)
    po_e = np.stack([pt_e[:, TYPE_OFFICE == k].sum(1) for k in range(3)], 1)
    pred = dict(pt=pt_e, ps=ps_e, type=t_hat, sub=s_hat, office=po_e.argmax(1), office_conf=po_e.max(1), type_top=pt_e.argmax(1),
                p_safety=sm.predict(Xe), h10=np.expm1(q[0.1].predict(Xe)), h50=np.expm1(q[0.5].predict(Xe)), h90=np.expm1(q[0.9].predict(Xe)),
                p_breach=bm.predict(Xe), X=Xe, hist=hist, freq=freq)
    return models, thr, pred


SUPPLY_CHANNELS = ["Call Centre", "IVRS", "Fuse Call Centre", "Mobile Application", "Chat Bot", "Social Media", "Website"]


def clusters(df, gap_min=30, min_size=3):
    """Online outage clusters: supply-fault channels only; complaints in one section chained while each arrives within gap_min of the previous."""
    d = df[df.source.isin(SUPPLY_CHANNELS)].sort_values(["section_name", "t0"]); new = (d.section_name != d.section_name.shift()) | ((d.t0 - d.t0.shift()).dt.total_seconds() > gap_min * 60)
    cid = new.cumsum(); size = cid.map(cid.value_counts())
    out = pd.Series(-1, index=df.index); out.loc[d.index] = np.where(size >= min_size, cid, -1)
    return out


# ================= validation report =================
fit_m = (lab.t0 < "2025-11-01").values; cal_m = ((lab.t0 >= "2025-11-01") & (lab.t0 < "2025-12-01")).values
rep_m = (lab.t0 >= "2025-12-01").values
models, thr, P = run(fit_m, cal_m, rep_m)
E = lab[rep_m].reset_index(drop=True)
yt, ys = E.y_type.values, E.y_sub.values
bt = type_baseline(lab[fit_m], E)
pt_sub_full = P["sub"]
rec_by_type = {TYPES[k]: {"baseline": round(float(((bt == k) & (yt == k)).sum() / max((yt == k).sum(), 1)), 3),
                          "samadhaan": round(float(((P["type"] == k) & (yt == k)).sum() / max((yt == k).sum(), 1)), 3), "n": int((yt == k).sum())} for k in range(len(TYPES))}
office_true = TYPE_OFFICE[yt]; office_base = TYPE_OFFICE[bt]
auto_t = P["pt"].max(1) >= thr["auto_type"]; auto_o = P["office_conf"] >= thr["auto_office"]
safety_flag = P["p_safety"] >= thr["safety_amber"]; safety_red = P["p_safety"] >= thr["safety_red"]
bt_hours = time_baseline(lab[fit_m], E)
closed = (E.closed & E.hours.notna()).values
br = E.breach.values; bflag = P["p_breach"] >= thr["breach"]
cl = clusters(E.assign(t0=E.t0))
E["cl"] = cl.values
def coherence(df):
    g = df[df.cl >= 0].groupby("cl").t1
    med = g.transform("median"); return float(((df.loc[df.cl >= 0, "t1"] - med).abs().dt.total_seconds() <= 3600).mean())
rng = np.random.default_rng(0)
shuf = E.copy(); shuf["cl"] = rng.permutation(E.cl.values)
supply_types = {TYPES.index("No Power Supply-Individual"), TYPES.index("No Power Supply-Area")}
in_cl = E.cl >= 0
# speed
t_s = time.time(); models["subtype"].predict(P["X"].iloc[:20000]); ms_per_1k = (time.time() - t_s) / 20 * 1000
report = {
    "protocol": "fit Apr-Oct 2025, thresholds tuned on Nov 2025, reported on Dec 2025-Jan 2026 (not used for fitting or tuning)",
    "rows_reported": int(len(E)),
    "category": {
        "type_accuracy": {"baseline": round(float((bt == yt).mean()), 4), "samadhaan_top1": round(float((P["type_top"] == yt).mean()), 4), "samadhaan_balanced": round(float((P["type"] == yt).mean()), 4)},
        "type_macro_recall": {"baseline": round(macro_recall(yt, bt, 7), 4), "samadhaan_top1": round(macro_recall(yt, P["type_top"], 7), 4), "samadhaan_balanced": round(macro_recall(yt, P["type"], 7), 4)},
        "subtype_macro_recall": {"samadhaan_balanced": round(macro_recall(ys, P["sub"], len(SUBTYPES)), 4)},
        "recall_by_type": rec_by_type, "prior_alpha": thr["prior_alpha"],
        "baseline_definition": "most common type for channel x section x consumer category (fallbacks: channel x category, channel)"},
    "safety": {"check_first_tier": {"recall": round(float(safety_flag[yt == EMERG].mean()), 3), "flagged_share": round(float(safety_flag.mean()), 4)},
               "red_alert_tier": {"recall": round(float(safety_red[yt == EMERG].mean()), 3), "flagged_share": round(float(safety_red.mean()), 4)},
               "AUC": round(float(roc_auc_score((yt == EMERG).astype(int), P["p_safety"])), 3),
               "baseline_recall": round(float((bt[yt == EMERG] == EMERG).mean()), 3), "n_emergency": int((yt == EMERG).sum()),
               "curve": [{"flagged_share": round(float((P["p_safety"] >= c).mean()), 4), "recall": round(float((P["p_safety"][yt == EMERG] >= c).mean()), 3)}
                         for c in np.quantile(P["p_safety"], [0.5, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97, 0.98, 0.99])]},
    "routing": {"accuracy": round(float((P["office"] == office_true).mean()), 4), "baseline": round(float((office_base == office_true).mean()), 4),
                "always_section_office": round(float((office_true == 0).mean()), 4)},
    "automation": {"type": {"threshold": round(thr["auto_type"], 4), "share": round(float(auto_t.mean()), 4), "accuracy": round(float((P["type_top"][auto_t] == yt[auto_t]).mean()), 4) if auto_t.any() else None},
                   "routing": {"threshold": round(thr["auto_office"], 4), "share": round(float(auto_o.mean()), 4), "accuracy": round(float((P["office"][auto_o] == office_true[auto_o]).mean()), 4) if auto_o.any() else None}},
    "resolution_time": {"MAE_hours": {"baseline": round(float(np.abs(bt_hours - E.hours.values)[closed].mean()), 2), "samadhaan": round(float(np.abs(P["h50"] - E.hours.values)[closed].mean()), 2)},
                        "median_AE_hours": {"baseline": round(float(np.median(np.abs(bt_hours - E.hours.values)[closed])), 2), "samadhaan": round(float(np.median(np.abs(P["h50"] - E.hours.values)[closed])), 2)},
                        "p10_p90_coverage": round(float(((E.hours.values >= P["h10"]) & (E.hours.values <= P["h90"]))[closed].mean()), 3)},
    "deadline_breach": {"actual_breach_rate": round(float(br.mean()), 3), "recall": round(float(bflag[br == 1].mean()), 3), "precision": round(float(br[bflag].mean()), 3),
                        "false_flag_rate": round(float(bflag[br == 0].mean()), 3), "AUC": round(float(roc_auc_score(br, P["p_breach"])), 3), "threshold": round(thr["breach"], 4),
                        "rules": {t: {"urban_h": RULE_H[t][0], "rural_h": RULE_H[t][1], "rule": RULE_NOTE[t]} for t in TYPES}},
    "clusters": {"rule": "supply-fault channels, same section, each complaint within 30 min of the previous, 3 or more complaints", "clusters": int(E.cl[in_cl].nunique()),
                 "complaints_in_clusters_share": round(float(in_cl.mean()), 3), "tickets_saved": int(in_cl.sum() - E.cl[in_cl].nunique()),
                 "area_outage_share_in_clusters": round(float((E.y_type[in_cl] == TYPES.index("No Power Supply-Area")).mean()), 3),
                 "area_outage_share_outside": round(float((E.y_type[~in_cl & E.source.isin(SUPPLY_CHANNELS)] == TYPES.index("No Power Supply-Area")).mean()), 3),
                 "supply_type_purity": round(float(E.y_type[in_cl].isin(supply_types).mean()), 3),
                 "completion_within_1h_of_cluster_median": round(coherence(E), 3), "same_for_random_groups": round(coherence(shuf), 3)},
    "speed": {"ms_per_1000_complaints_type_model": round(ms_per_1k, 1), "cpu_threads": 2},
}
json.dump(report, open(os.path.join(OUT, "metrics.json"), "w"), indent=2)
log(json.dumps({k: report[k] for k in ["category", "safety", "routing", "automation", "resolution_time", "deadline_breach", "clusters", "speed"]}, indent=1, default=str)[:4000])

# ================= final model + hidden-test predictions =================
fit_f = (lab.t0 < "2026-01-01").values; cal_f = (lab.t0 >= "2026-01-01").values
models_f, thr_f, PF = run(fit_f, cal_f, None, final=True)
te_t0 = ts(te, "complaint_date", "complaint_time")
urban_te = (te.segment_rural_urban == "URBAN").values
types = np.array(TYPES)[PF["type"]]
completion = te_t0 + pd.to_timedelta(PF["h50"], unit="h")
sub = pd.DataFrame({"complaint_id": te.complaint_id, "complaint_type": types,
                    "complaint_sub_type": [SUBTYPES[j][1] for j in PF["sub"]], "complaint_status": "Notification Closed",
                    "completion_by_date": completion.dt.strftime("%Y-%m-%d"), "completion_time": completion.dt.strftime("%H:%M:%S"),
                    "office_that_resolved_it": np.array(OFFICES)[PF["office"]],
                    "pred_hours_p10": PF["h10"].round(2), "pred_hours_p50": PF["h50"].round(2), "pred_hours_p90": PF["h90"].round(2),
                    "p_safety": PF["p_safety"].round(5), "safety_flag": (PF["p_safety"] >= thr_f["safety_amber"]).astype(int), "safety_red": (PF["p_safety"] >= thr_f["safety_red"]).astype(int),
                    "p_breach": PF["p_breach"].round(4), "breach_flag": (PF["p_breach"] >= thr_f["breach"]).astype(int),
                    "auto_routed": (PF["office_conf"] >= thr_f["auto_office"]).astype(int), "auto_classified": (PF["pt"].max(1) >= thr_f["auto_type"]).astype(int)})
te_c = te.assign(t0=te_t0); sub["cluster_id"] = clusters(te_c).values
sub.to_csv(os.path.join(OUT, "submission_ps6_vanter.csv"), index=False)
log("submission rows", len(sub), "types", sub.complaint_type.value_counts(normalize=True).round(3).to_dict())

# ================= export for Node =================
for k, m in models_f.items(): json.dump(m.dump_model(), open(os.path.join(OUT, f"model_{k}.json"), "w"))
hist_f = lab[fit_f]
recent_f = hist_f.t0.max() - pd.Timedelta(days=92)
def enc_tables(h):
    glob = h.complaint_type.value_counts(normalize=True).reindex(TYPES).fillna(0)
    out = {}
    for key, name in [(["section_name"], "sec"), (["source", "segment_rural_urban"], "srcseg"), (["source", "section_name"], "srcsec")]:
        mix = pd.crosstab([h[k] for k in key], h.complaint_type).reindex(columns=TYPES, fill_value=0)
        out[name] = {"|".join(map(str, i if isinstance(i, tuple) else (i,))): r.astype(int).tolist() for i, r in mix.iterrows()}
    return {"global": glob.round(6).tolist(), "smoothing": 50, "counts": out}
tot = stream.groupby("section_name", observed=True).size()
t_sec = stream.t0.astype("datetime64[s]").astype("int64")
days = max(1.0, (t_sec.max() - t_sec.min()) / 86400)
meta = {"types": TYPES, "subtypes": SUBTYPES, "offices": OFFICES, "type_office": TYPE_OFFICE.tolist(), "categories": cats,
        "features": FEATS, "thresholds": thr_f, "freq": PF["freq"].round(6).tolist(), "rules_hours": RULE_H, "rules_note": RULE_NOTE,
        "priors_all": enc_tables(hist_f), "priors_recent": enc_tables(hist_f[hist_f.t0 >= recent_f]),
        "section_rate_per_hour": (tot / (days * 24)).round(6).to_dict(), "windows": dict(PAST)}
json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"))
# intake stream for the app (val + test intake only, no targets) and Python features for the parity check
keep = ["complaint_id", "complaint_date", "complaint_time", "source", "circle_name", "division_name", "sub_division_name", "section_name", "segment_rural_urban", "category"]
pd.concat([va[keep], te[keep]]).assign(complaint_date=lambda x: x.complaint_date.dt.strftime("%Y-%m-%d")).to_json(os.path.join(OUT, "intake_stream.json"), orient="records")
par = PF["X"].iloc[:3000].copy()
for c in CAT_COLS: par[c] = par[c].astype(str)
par.assign(complaint_id=te.complaint_id.values[:3000], p_type=list(map(list, PF["pt"][:3000].round(8))), h50=PF["h50"][:3000], p_breach=PF["p_breach"][:3000], p_safety=PF["p_safety"][:3000]).to_json(
    os.path.join(OUT, "parity_sample.json"), orient="records")
log("exported")
