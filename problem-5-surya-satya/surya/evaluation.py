"""Aggregate, consumer-disjoint checks. No labels from validation enter training."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .data import EXP, GEN, GROSS, ID, IMP, KW, POST
from .models import MIN_HOMES, buyer_months, pretty_circle


def baseline(train, score, *, prospective=False):
    """Capacity times training circle-month median kWh/kW, with sparse fallbacks."""
    t, v = train.copy(), score.copy()
    if not prospective:
        for f in (t, v):
            f["month"] = f[POST].dt.month
    t = t.loc[t[KW] > 0].copy()
    t["yield"] = t[GEN] / t[KW]
    by_place = t.groupby(["circle", "month"])["yield"].median()
    by_month = t.groupby("month")["yield"].median()
    local = by_place.reindex(pd.MultiIndex.from_frame(v[["circle", "month"]])).to_numpy()
    regional = v.month.map(by_month).fillna(t["yield"].median()).to_numpy()
    cap = v[KW].where(v[KW] > 0, t[KW].median()).to_numpy()
    return np.where(np.isfinite(local), local, regional) * cap


def metrics(f, pred, true, base):
    pred, true, base = map(np.asarray, (pred, true, base))
    point = pred[:, 1] if pred.ndim == 2 else pred
    err = float(np.mean(np.abs(true - point)))
    ref = float(np.mean(np.abs(true - base)))
    result = {"rows": len(f), "homes": int(f[ID].nunique()), "mae": err,
              "baseline": ref, "gain": 100 * (1 - err / ref) if ref > 0 else None}
    if pred.ndim == 2:
        result["coverage"] = float(100 * np.mean((true >= pred[:, 0]) & (true <= pred[:, 2])))
        result["width"] = float(np.mean(pred[:, 2] - pred[:, 0]))
    return result


def breakdown(f, pred, base):
    f = f.reset_index(drop=True)
    sections = {}
    sizes = pd.cut(f[KW], [-np.inf, 0, 1.5, 3.5, np.inf],
                   labels=["Unrecorded", "Up to 1.5 kW", "Over 1.5 to 3.5 kW", "Over 3.5 kW"])
    for label, categories in [("circle", f.circle.map(pretty_circle)), ("capacity", sizes)]:
        rows = []
        for name, group in f.groupby(categories, observed=True):
            if group[ID].nunique() >= MIN_HOMES:
                idx = group.index.to_numpy()
                rows.append({"label": str(name), **metrics(group, pred[idx], group[GEN], base[idx])})
        sections[label] = rows
    return sections


def evaluate(model, train, val):
    p, gross, balance = model.estimate(val)
    b = baseline(train, val)
    physical_base = val[IMP].to_numpy() - val[EXP].to_numpy() + b
    positive = (val[EXP] > 0).to_numpy()
    buyer = buyer_months(val)
    buyer = buyer[buyer.month.isin(model.meta["months"])].reset_index(drop=True)
    if buyer.empty:
        raise ValueError("No eligible household validation months.")
    bp = model.yield_band(buyer) * buyer[KW].to_numpy()[:, None]
    bb = baseline(buyer_months(train), buyer, prospective=True)
    report = {
        "bill": metrics(val, p, val[GEN], b),
        "gross": metrics(val, gross, val[GROSS], physical_base),
        "balance": metrics(val, balance, val[GROSS], physical_base),
        "buyer": metrics(buyer, bp, buyer[GEN], bb),
        "groups": {"bill": breakdown(val, p, b), "buyer": breakdown(buyer, bp, bb)},
        "train_rows": len(train),
        "train_homes": int(train[ID].nunique()),
    }
    if val.loc[positive, ID].nunique() >= MIN_HOMES:
        report["exporting"] = metrics(val[positive], p[positive], val.loc[positive, GEN], b[positive])
    return report


def predict_table(model, frame):
    """Positions are one-based. They distinguish repeated posting dates without IDs."""
    p, gross, balance = model.estimate(frame)
    return pd.DataFrame({
        "row_number": np.arange(1, len(frame) + 1), "generation_p10_kwh": p[:, 0],
        "tot_sol_gen_units_kwh": p[:, 1], "generation_p90_kwh": p[:, 2],
        "gross_cons_units": gross, "meter_balance_kwh": balance,
    }).round(4)
