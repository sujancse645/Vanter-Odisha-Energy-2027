"""Comparable homes from training only and out-of-sample before/after evidence."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .data import EXP, GEN, ID, IMP, KW, METER, NET, POST
from .models import MIN_HOMES, buyer_months, pretty_circle
from .planner import direct_use


def histories(frame, months, *, clean_flows):
    """Match complete calendar months to a pre-installation import reference."""
    dates = frame[[METER, NET]]
    dated = frame[POST].notna()
    gap = pd.Timedelta(days=30)
    pre = frame.loc[dated & (frame[POST] <= dates.min(axis=1) - gap)
                    & frame.ucrate_cat.eq("DOM_OTH") & frame[EXP].eq(0)
                    & frame[IMP].ge(0)].copy()
    pre["period"] = pre[POST].dt.to_period("M")
    usage = pre.groupby([ID, "period"])[IMP].sum().groupby(level=0).agg(["size", "median"])
    before = usage.loc[(usage["size"] >= 3) & (usage["median"] > 0), "median"]

    mature = frame.loc[dated & (frame[POST] >= dates.max(axis=1) + gap)]
    after = buyer_months(mature)
    after = after[after.month.isin(months) & after[ID].isin(before.index)].copy()
    after["before"] = after[ID].map(before)
    after["valid"] = after[EXP].between(0, after[GEN]) & after[IMP].ge(0)
    if clean_flows:
        after = after.loc[after.valid]
    keep = after.groupby(ID).period.transform("nunique") >= 2
    return after.loc[keep].reset_index(drop=True)


def twin_profiles(train, months):
    """An ID-free local index. The web API returns cohort summaries only."""
    after = histories(train, months, clean_flows=True)
    groups = after.groupby(ID).agg(
        circle=("circle", "first"), before=("before", "first"), size=(KW, "median"),
        output=(GEN, "mean"), exported=(EXP, "mean"), imported=(IMP, "mean"),
        periods=("period", "nunique"),
    )
    groups["circle"] = groups.circle.map(pretty_circle)
    # Do not preserve the order of utility IDs.
    return groups.sample(frac=1, random_state=73).to_dict("records")


def percentiles(values):
    return [float(n) for n in np.quantile(values, [.1, .5, .9])]


def match_twins(profiles, home, size):
    feasible = [p for p in profiles if .75 * home.demand <= p["before"] <= 1.25 * home.demand
                and abs(p["size"] - size) <= .5 + 1e-9]
    local = [p for p in feasible if p["circle"] == home.circle]
    scope = "local" if len(local) >= MIN_HOMES else "pooled"
    group = local if scope == "local" else feasible
    if len(group) < MIN_HOMES:
        return None

    generated = np.array([p["output"] for p in group])
    exported = np.array([p["exported"] for p in group])
    used = generated - exported
    paid = used * home.rate + exported * home.credit
    positive = generated > 0
    share = None
    if int(positive.sum()) >= MIN_HOMES:
        share = percentiles(100 * used[positive] / generated[positive])
    return {
        "scope": scope, "homes": len(group),
        "periods": sum(p["periods"] for p in group),
        "before": float(np.median([p["before"] for p in group])),
        "after": float(np.median([p["imported"] for p in group])),
        "generation": percentiles(generated), "benefit": percentiles(paid),
        "share": share,
    }


def _summary(frame):
    """Generation is scored on every eligible row, including metering anomalies."""
    if frame[ID].nunique() < MIN_HOMES:
        return None
    err = frame.estimate - frame[GEN]
    return {
        "homes": int(frame[ID].nunique()), "rows": len(frame),
        "measured": float(frame[GEN].mean()), "estimate": float(frame.estimate.mean()),
        "mae": float(err.abs().mean()), "bias": float(err.mean()),
        "coverage": float(100 * frame[GEN].between(frame.low, frame.high).mean()),
        "within": int(frame[GEN].between(frame.low, frame.high).sum()),
    }


def replay(model, validation):
    """Predict before using post-installation flows to evaluate the projections."""
    frame = histories(validation, model.meta["months"], clean_flows=False)
    if frame[ID].nunique() < MIN_HOMES:
        return []
    bounds = model.yield_band(frame[["circle", "month", KW]]) * frame[KW].to_numpy()[:, None]
    frame[["low", "estimate", "high"]] = bounds
    frame["expected_use"] = direct_use(bounds[:, 1], frame.before.to_numpy(), model.meta["curve"])
    frame["actual_use"] = frame[GEN] - frame[EXP]
    groups = [(None, frame), *frame.groupby("circle")]
    out = []
    for circle, sample in groups:
        summary = _summary(sample)
        if summary is None:
            continue
        summary["circle"] = pretty_circle(circle) if circle is not None else None
        summary["monthly"] = []
        for m, data in sample.groupby("month"):
            step = _summary(data)
            if step is not None:
                summary["monthly"].append({"month": int(m), **step})
        # Flow-based economics exclude inconsistent periods without changing generation MAE.
        valid = sample.loc[sample.valid]
        summary["energy"] = None
        if valid[ID].nunique() >= MIN_HOMES:
            summary["energy"] = {
                "rows": len(valid), "homes": int(valid[ID].nunique()),
                "before": float(valid.before.mean()), "after": float(valid[IMP].mean()),
                "used": float(valid.actual_use.mean()), "exported": float(valid[EXP].mean()),
                "expectedUse": float(valid.expected_use.mean()),
                "expectedExport": float((valid.estimate - valid.expected_use).mean()),
            }
        out.append(summary)
    return out


def build_evidence(model, train, val):
    return {"profiles": twin_profiles(train, model.meta["months"]), "replay": replay(model, val)}
