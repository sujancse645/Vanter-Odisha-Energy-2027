"""NIDAAN training: chooses models by grouped cross-validation on train, reports on val (never used to choose), then
refits on train+val and predicts the hidden test.   DATA_DIR=path/to/statement_3 python ml/train.py"""
import json, os, time, warnings
import numpy as np, pandas as pd, lightgbm as lgb
from sklearn.model_selection import GroupKFold
from features import (CLASSES, prep, inspection_features, slog, sexp, feeder_panel, FEED, name_signal)
from trueloss import trueloss, lag_test
warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.environ.get("DATA_DIR", os.path.join(HERE, "..", "data", "statement_3"))
OUT = os.environ.get("OUT_DIR", os.path.join(HERE, "out")); os.makedirs(OUT, exist_ok=True); T0 = time.time()
SYN = os.path.exists(os.path.join(DATA, "SYNTHETIC.txt"))   # results from made-up data are always labelled as such
log = lambda *a: print(f"[{time.time()-T0:5.0f}s]", *a, flush=True)
rd = lambda s, t: pd.read_parquet(os.path.join(DATA, s, f"{t}.parquet"))
BASE = dict(verbose=-1, seed=7, feature_fraction=.6, bagging_fraction=.8, bagging_freq=1, num_threads=os.cpu_count() or 2)
GRID = [dict(learning_rate=.05, num_leaves=15, min_data_in_leaf=80, lambda_l2=10), dict(learning_rate=.05, num_leaves=47, min_data_in_leaf=40, lambda_l2=5)]
wape = lambda y, p: float(np.abs(y - p).sum() / max(np.abs(y).sum(), 1e-9)); mae = lambda y, p: float(np.abs(y - p).mean())


def macro(y, p): return float(np.mean([(p[y == k] == k).mean() for k in np.unique(y)]))


# =============== 1. FindingCast: what an inspection finds, and how large the assessment is ===============
tr, va, te = [prep(rd(s, "enforcement_inspections")) for s in ["train", "val", "test"]]
known = pd.concat([tr, va], ignore_index=True)
intake = pd.concat([x[["k_sec", "k_sub", "k_div", "day"]] for x in [tr, va, te]], ignore_index=True)
AM = [c for c in ["amount", "prov_net_bill_amount", "final_net_bill_amoun"] if c in tr]
yc = lambda d: d.irregularity_found.map({c: i for i, c in enumerate(CLASSES)}).fillna(0).astype(int).values
gkf = list(GroupKFold(3).split(tr, groups=tr.consumer_id))


def fold_sets(mode):
    out = []
    for a, b in gkf:
        A, B = tr.iloc[a].reset_index(drop=True), tr.iloc[b].reset_index(drop=True)
        out.append((A, B, inspection_features(A, A, intake, mode), inspection_features(B, A, intake, mode), b))
    return out


def cv_class(F):
    best = None
    for g in GRID:
        oof, its = np.zeros((len(tr), 5)), []
        for A, B, XA, XB, b in F:
            m = lgb.train(dict(BASE, **g, objective="multiclass", num_class=5), lgb.Dataset(XA, yc(A)), 700, valid_sets=[lgb.Dataset(XB, yc(B))], callbacks=[lgb.early_stopping(40, verbose=False)])
            oof[b] = m.predict(XB); its.append(m.best_iteration)
        ll = -np.log(np.clip(oof[np.arange(len(tr)), yc(tr)], 1e-9, 1)).mean()
        if best is None or ll < best[0]: best = (ll, g, max(20, int(np.mean(its))), oof)
    y, freq = yc(tr), np.bincount(yc(tr), minlength=5) / len(tr) + 1e-6
    alpha = max(np.arange(0, 1.01, .1), key=lambda a: macro(y, (best[3] / freq ** a).argmax(1)))
    return best[1], best[2], float(alpha), freq


def cv_amount(F, col):
    y = tr[col].astype(float).values; res = []
    for space in ["log", "raw"]:
        f = slog if space == "log" else (lambda v: v)
        for g in GRID:
            oof, its = np.zeros(len(tr)), []
            for A, B, XA, XB, b in F:
                m = lgb.train(dict(BASE, **g, objective="l1"), lgb.Dataset(XA, f(A[col].astype(float).values)), 700, valid_sets=[lgb.Dataset(XB, f(B[col].astype(float).values))], callbacks=[lgb.early_stopping(40, verbose=False)])
                oof[b] = sexp(m.predict(XB)) if space == "log" else m.predict(XB); its.append(m.best_iteration)
            res.append((mae(y, oof), space, g, max(20, int(np.mean(its))), oof))
    return min(res, key=lambda x: x[0])


def fit_amount(cfg, X, y, obj="l1", **k):
    _, space, g, n, _ = cfg; return space, lgb.train(dict(BASE, **g, objective=obj, **k), lgb.Dataset(X, slog(y) if space == "log" else y), n)


pa = lambda sm, X: sexp(sm[1].predict(X)) if sm[0] == "log" else sm[1].predict(X)


def class_base(hist, q):
    p = pd.Series(np.nan, index=q.index)
    for k in ["k_sec", "k_sub", "k_div"]: p = p.fillna(q[k].map(hist.assign(y=yc(hist)).groupby(k).y.agg(lambda s: s.value_counts().index[0])))
    return p.fillna(0).astype(int).values


def amt_base(hist, q, col):
    p = pd.Series(np.nan, index=q.index)
    for k in ["k_sec", "k_sub", "k_div"]: p = p.fillna(q[k].map(hist.groupby(k)[col].median()))
    return p.fillna(hist[col].median()).values


log("inspection features"); insp, cfgs = {}, {}
yv, av = yc(va), va.amount.astype(float).values; bc, ba = class_base(tr, va), amt_base(tr, va, "amount")
for mode in ["score", "plan"]:
    F = fold_sets(mode); g, n, alpha, freq = cv_class(F); log(mode, "classifier chosen", g["num_leaves"], "leaves", n, "rounds, alpha", round(alpha, 1))
    ac = {c: cv_amount(F, c) for c in (AM if mode == "score" else ["amount"])}; log(mode, "amount models chosen", {c: (v[1], v[3]) for c, v in ac.items()})
    XT, XV = inspection_features(tr, tr, intake, mode), inspection_features(va, tr, intake, mode)
    cm = lgb.train(dict(BASE, **g, objective="multiclass", num_class=5), lgb.Dataset(XT, yc(tr)), n); P = cm.predict(XV)
    top, bal = P.argmax(1), (P / freq ** alpha).argmax(1)
    p50 = pa(fit_amount(ac["amount"], XT, tr.amount.astype(float).values), XV)
    q = [pa(fit_amount(ac["amount"], XT, tr.amount.astype(float).values, "quantile", alpha=a), XV) for a in (.1, .9)]
    # range widening is calibrated on one half of validation consumers and measured on the other half
    h = pd.util.hash_array(va.consumer_id.values.astype(str)) % 2 == 0; z = slog(av); lo, hi = slog(q[0]), slog(q[1])
    w = float(np.quantile(np.maximum(lo - z, z - hi)[h], .8)); cov = float(((z >= lo - w) & (z <= hi + w))[~h].mean())
    cfgs[mode] = dict(g=g, n=n, alpha=alpha, freq=freq, ac=ac, w=w)
    insp[mode] = {"accuracy": round(float((top == yv).mean()), 4), "macro_recall_balanced": round(macro(yv, bal), 4), "accuracy_balanced": round(float((bal == yv).mean()), 4),
                  "macro_recall_top": round(macro(yv, top), 4), "amount_MAE": round(mae(av, p50)), "amount_WAPE": round(wape(av, p50), 4), "amount_median_AE": round(float(np.median(np.abs(av - p50)))),
                  "range_coverage": round(cov, 3), "recall_by_type": {c: {"baseline": round(float((bc[yv == i] == i).mean()), 3), "top": round(float((top[yv == i] == i).mean()), 3), "balanced": round(float((bal[yv == i] == i).mean()), 3), "n": int((yv == i).sum())} for i, c in enumerate(CLASSES) if (yv == i).any()},
                  "drivers": [k for k, _ in sorted(zip(XT.columns, cm.feature_importance("gain")), key=lambda t: -t[1])[:6]]}
    log(mode, {k: insp[mode][k] for k in ["accuracy", "macro_recall_balanced", "amount_MAE"]})
insp["baseline"] = {"definition": "most common finding / median amount in the same section", "accuracy": round(float((bc == yv).mean()), 4), "macro_recall": round(macro(yv, bc), 4),
                    "amount_MAE": round(mae(av, ba)), "amount_WAPE": round(wape(av, ba), 4), "amount_median_AE": round(float(np.median(np.abs(av - ba))))}
insp["always_most_common_accuracy"] = round(float((yv == np.bincount(yc(tr)).argmax()).mean()), 4); insp["n"] = int(len(va))

# hidden test
c = cfgs["score"]; XK, XE = inspection_features(known, known, intake, "score"), inspection_features(te, known, intake, "score")
P = lgb.train(dict(BASE, **c["g"], objective="multiclass", num_class=5), lgb.Dataset(XK, yc(known)), c["n"]).predict(XE)
sub = te[["consumer_id", "inspection_date", "circle_name", "division", "sub_division", "section"]].copy()
sub["irregularity_found"] = np.array(CLASSES)[P.argmax(1)]; sub["irregularity_found_balanced"] = np.array(CLASSES)[(P / c["freq"] ** c["alpha"]).argmax(1)]
for i, k in enumerate(CLASSES): sub[f"p_{k}"] = P[:, i].round(4)
for col in AM: sub[col] = np.maximum(0, pa(fit_amount(c["ac"][col], XK, known[col].astype(float).values), XE)).round(0)
qs = [slog(pa(fit_amount(c["ac"]["amount"], XK, known.amount.astype(float).values, "quantile", alpha=a), XE)) for a in (.1, .9)]
sub["amount_p10"] = np.minimum(np.maximum(0, sexp(qs[0] - c["w"])), sub.amount).round(0); sub["amount_p90"] = np.maximum(sexp(qs[1] + c["w"]), sub.amount).round(0)
sub.to_csv(os.path.join(OUT, "submission_inspections.csv"), index=False); log("inspection predictions", len(sub))

# =============== 2. Feeder ledger: billed energy, billed amount, collected amount from input energy ===============
ft, fv, fe = [feeder_panel(rd(s, "feeder_energy_monthly")) for s in ["train", "val", "test"]]
TG = {"billed_energy_kwh": "kWh billed", "amount_billed_inr": "amount billed", "amount_collected_inr": "amount collected"}
inp = lambda d: d.input_energy_kwh.clip(lower=0).fillna(0).values
def ratio(d, t): return np.clip(np.where(inp(d) > 0, d[t].values / np.maximum(inp(d), 1), 0), 0, 3 if t.startswith("billed") else 40)
def with_name(A, B, y): # out-of-fold name signal for A, plain for B
    sA = np.zeros(len(A))
    for a, b in GroupKFold(4).split(A, groups=A.feeder_mask_id): sA[b] = name_signal(A.iloc[a], A.iloc[b], y[a])
    return A[FEED].assign(f_name=sA), B[FEED].assign(f_name=name_signal(A, B, y))
def fbase(A, B, t): r = ratio(A, t); m = pd.Series(r[inp(A) > 0]).groupby(A.f_moy.values[inp(A) > 0]).median(); return inp(B) * B.f_moy.map(m).fillna(np.median(r)).values
FG = [dict(learning_rate=.03, num_leaves=7, min_data_in_leaf=60, lambda_l2=20), dict(learning_rate=.03, num_leaves=23, min_data_in_leaf=30, lambda_l2=10)]


def feeder_fit(A, B, t, g, n):
    y = ratio(A, t); XA, XB = with_name(A, B, y); w = np.maximum(inp(A), 1) / max(inp(A).mean(), 1)   # weighted L1 on the ratio = absolute error in kWh / INR
    return np.maximum(0, np.mean([lgb.train(dict(BASE, **g, objective="l1", seed=s), lgb.Dataset(XA, y, weight=w), n).predict(XB) for s in (1, 2, 3)], 0)) * inp(B)


def feeder_cv(t):
    res = []; folds = list(GroupKFold(4).split(ft, groups=ft.feeder_mask_id)); y = ft[t].values
    for g in FG:
        for n in (120, 300, 600):
            o = np.zeros(len(ft))
            for a, b in folds:
                A, B = ft.iloc[a].reset_index(drop=True), ft.iloc[b].reset_index(drop=True); yr = ratio(A, t); XA, XB = cache.setdefault((t, b[0]), with_name(A, B, yr))
                o[b] = np.maximum(0, lgb.train(dict(BASE, **g, objective="l1"), lgb.Dataset(XA, yr, weight=np.maximum(inp(A), 1) / inp(A).mean()), n).predict(XB)) * inp(B)
            res.append((wape(y, o), g, n))
    return min(res, key=lambda x: x[0])


def atc(i, b, a, c):
    be = np.where(i > 0, b / np.maximum(i, 1), 0); ce = np.where(a > 0, np.minimum(1, c / np.maximum(a, 1)), 0); return be, ce, (1 - be * ce) * 100


cache, fm, pv, fcfg = {}, {}, {}, {}
for t in TG:
    fcfg[t] = feeder_cv(t); pv[t] = feeder_fit(ft, fv, t, *fcfg[t][1:]); b = fbase(ft, fv, t)
    fm[t] = {"label": TG[t], "baseline_WAPE": round(wape(fv[t].values, b), 4), "nidaan_WAPE": round(wape(fv[t].values, pv[t]), 4)}; log("feeder", fm[t])


def per_feeder(d, b, a, c):
    x = pd.DataFrame({"id": d.feeder_mask_id.values, "i": inp(d), "b": b, "a": a, "c": c}).groupby("id").sum(); be, ce, l = atc(x.i.values, x.b.values, x.a.values, x.c.values)
    return x.assign(be=be, ce=ce, loss=l, lost=np.maximum(0, x.i * (1 - be * ce)))


K3 = list(TG); act = per_feeder(fv, *[fv[t].values for t in K3]); prd = per_feeder(fv, *[pv[t] for t in K3]); bas = per_feeder(fv, *[fbase(ft, fv, t) for t in K3])
k = max(5, round(.2 * len(act))); hit = lambda x: float(act.loc[x.lost.nlargest(k).index].lost.sum() / act.lost.nlargest(k).sum())
feeder_metrics = {"targets": fm, "loss_points_MAE": {"baseline": round(mae(act.loss, bas.loss), 2), "nidaan": round(mae(act.loss, prd.loss), 2)},
                  "worst_feeders": {"k": int(k), "of": int(len(act)), "loss_captured_baseline": round(hit(bas), 4), "loss_captured_nidaan": round(hit(prd), 4), "loss_captured_input_only": round(float(act.loc[act.i.nlargest(k).index].lost.sum() / act.lost.nlargest(k).sum()), 4)}, "n_rows": int(len(fv))}
fk = pd.concat([ft, fv], ignore_index=True); pe = {t: feeder_fit(fk, fe, t, *fcfg[t][1:]) for t in K3}
fs = fe[["rid", "month", "feeder_mask_id", "feeder_name", "input_energy_kwh"]].copy()
for t in K3: fs[t] = pe[t].round(2)
be, ce, l = atc(inp(fe), *[pe[t] for t in K3]); fs["billing_efficiency"], fs["collection_efficiency"], fs["atc_loss_pct"] = be.round(4), ce.round(4), l.round(2)
fs.sort_values("rid").drop(columns="rid").to_csv(os.path.join(OUT, "submission_feeders.csv"), index=False); log("feeder predictions", len(fs))
# robustness: 30% of validation months removed
rng = np.random.default_rng(0); keep = rng.random(len(fv)) > .3; fv2 = feeder_panel(fv[keep][["month", "feeder_mask_id", "feeder_name", "input_energy_kwh"] + K3])
feeder_metrics["robust_30pct_months_missing_WAPE"] = round(wape(fv2[K3[0]].values, feeder_fit(ft, fv2, K3[0], *fcfg[K3[0]][1:])), 4)

# =============== 3. TrueLoss + app files ===============
feeder_metrics["trueloss_next_month"] = lag_test(fk)
rows = []
for d, est in [(fk, False), (fe.assign(**pe), True)]:
    for fid, g in d.sort_values("mi").groupby("feeder_mask_id"):
        i, b, a, cc = [g[x].astype(float).fillna(0).values for x in ["input_energy_kwh"] + K3]; I, B, A, C = i.sum(), b.sum(), a.sum(), cc.sum()
        if I <= 0: continue
        be_, ce_, l_ = [float(np.ravel(x)[0]) for x in atc(np.array([I]), np.array([B]), np.array([A]), np.array([C]))]; tl = None if est else trueloss(g.mi.values, i, b)
        true = (tl["loss"] if tl else max(0., 1 - be_)) * 100; rate = A / B if B > 0 else 0
        rows.append(dict(id=fid, name=str(g.feeder_name.iloc[0]), estimated=est, months=[dict(m=str(m)[:7], input=round(x), billed=round(y), amount=round(z), collected=round(w)) for m, x, y, z, w in zip(g.month, i, b, a, cc)],
                         input=round(I), billed=round(B), amount=round(A), collected=round(C), billing_eff=round(be_, 4), collection_eff=round(ce_, 4), atc=round(l_, 2), billing_loss=round((1 - be_) * 100, 2),
                         collection_loss=round(be_ * (1 - ce_) * 100, 2), true_loss=round(true, 2), lag=tl and round(tl["lag"], 2), method="lag-corrected" if tl else ("model estimate" if est else "cumulative"),
                         negative_months=int((b > i * 1.0001).sum()), rate=round(rate, 2), lost_value=round(max(0, I * true / 100) * rate + max(0, A - C))))
json.dump(sorted(rows, key=lambda r: -r["lost_value"]), open(os.path.join(OUT, "feeders.json"), "w"))
# area forecast with the past-only planning model
last = known.day.max(); areas = known.groupby("k_sec").agg(circle_name=("circle_name", "first"), division=("division", "first"), sub_division=("sub_division", "first"), section=("section", "first"), k_sub=("k_sub", "first"), k_div=("k_div", "first"),
    visits=("amount", "size"), assessed=("amount", "sum"), median=("amount", "median"), sd=("amount", "std"), last=("day", "max")).reset_index()
areas["recent"] = areas.k_sec.map(known[known.day > last - 90].groupby("k_sec").size()).fillna(0).astype(int)
q = areas.assign(consumer_id=[f"_plan{i}" for i in range(len(areas))], day=last + 7); c = cfgs["plan"]
XK, XA = inspection_features(known, known, intake, "plan"), inspection_features(q, known, intake, "plan"); P = lgb.train(dict(BASE, **c["g"], objective="multiclass", num_class=5), lgb.Dataset(XK, yc(known)), c["n"]).predict(XA)
cap = known.amount.quantile(.99); gm = known.amount.clip(upper=cap).mean(); sm = known.assign(a=known.amount.clip(upper=cap))
dv = sm.groupby("k_div").a.agg(["sum", "size"]); dm = (dv["sum"] + 20 * gm) / (dv["size"] + 20); sb = sm.groupby("k_sub").a.agg(["sum", "size"])
sbm = (sb["sum"] + 20 * dm.reindex([x.rsplit("|", 1)[0] for x in sb.index]).values) / (sb["size"] + 20); ss = sm.groupby("k_sec").a.sum()
areas["expected"] = ((areas.k_sec.map(ss) + 20 * areas.k_sub.map(sbm)) / (areas.visits + 20)).round(0); s0 = sm.a.std(); areas["uncertainty"] = (s0 / np.sqrt(areas.visits + 20)).round(0)
names = {"DT": "direct tapping", "DAE": "DAE", "UUE": "unauthorised use", "FSMTR": "faulty meter", "NOIRR": "no irregularity"}
ar = [dict(id=r.k_sec, circle=r.circle_name, division=r.division, sub_division=r.sub_division, section=r.section, visits=int(r.visits), recent=int(r.recent), days_since=int(last - r["last"]), assessed=int(r.assessed), median=int(r["median"]), expected=int(r.expected),
           uncertainty=int(r.uncertainty), mix={k: round(float(P[i, j]), 3) for j, k in enumerate(CLASSES)}, likely=names[CLASSES[int(P[i].argmax())]]) for i, r in areas.iterrows()]
json.dump(ar, open(os.path.join(OUT, "areas.json"), "w"))
mo = known.assign(m=pd.to_datetime(known.inspection_date).dt.strftime("%Y-%m")).groupby("m").amount.agg(["size", "sum"])
json.dump({"inspections": insp, "feeders": feeder_metrics, "timeline": [dict(m=i, visits=int(r["size"]), assessed=int(r["sum"])) for i, r in mo.iterrows()], "demo": SYN,
           "counts": {"inspections": int(len(known)), "feeders": len(rows), "areas": len(ar)}, "protocol": "Models chosen by grouped cross-validation on train; reported on val, which was not used to choose models."}, open(os.path.join(OUT, "metrics.json"), "w"), indent=1)
log("done ->", OUT)
