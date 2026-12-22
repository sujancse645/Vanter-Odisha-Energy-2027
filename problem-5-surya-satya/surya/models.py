"""Two disjoint feature contracts for prospective sizing and bill reconstruction."""
from __future__ import annotations

import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

from .data import EXP, GEN, GROSS, ID, IMP, KW, METER, NET, POST

MIN_HOMES = 10
SEED = 530
THREADS = 4
QUANTILES = "MultiQuantile:alpha=0.1,0.5,0.9"


def pretty_circle(raw: str) -> str:
    area, sep, name = raw.partition(",")
    numeral = re.search(r"\b(I{1,3}|IV)\b", area)
    return (name.strip() if sep else area.strip()) + (" " + numeral[0] if numeral else "")


def installed(frame):
    return frame[METER].fillna(frame[NET])


def buyer_months(f):
    """Keep mature household postings and combine multiple bills in one month."""
    age = (f[POST] - installed(f)).dt.days
    x = f.loc[age.ge(30) & f[KW].between(0.5, 10) & f.ucrate_cat.eq("DOM_OTH")].copy()
    x["period"] = x[POST].dt.to_period("M")
    g = x.groupby([ID, "period"], as_index=False).agg({
        "circle": "first", KW: "max", GEN: "sum", IMP: "sum", EXP: "sum"
    })
    g["month"] = g.period.dt.month
    return g


def bill_features(f):
    """One posting only. No consumer identifier, labels, or post-period summaries."""
    age = (f[POST] - installed(f)).dt.days
    net_age = (f[POST] - f[NET]).dt.days
    d = pd.DataFrame(index=f.index)
    for c in ("circle", "ucrate_cat", "phase_supply_type"):
        d[c] = f[c].fillna("unknown").astype(str)
    for c in (KW, "volt_lvl", "new_kva_kw_load_md", "sanc_load", "bill_load", IMP, EXP):
        d[c] = f[c].astype(float)
    d["month"] = f[POST].dt.month
    d["day"] = f[POST].dt.day
    d["age"] = age.clip(-60, 365)
    d["net_age"] = net_age.clip(-60, 365)
    d["missing_meter"] = f[METER].isna().astype(float)
    d["net"] = f[IMP] - f[EXP]
    d["flows"] = f[IMP] + f[EXP]
    d["size_unknown"] = (f[KW] <= 0).astype(float)
    for col in (IMP, EXP):
        d[col + "_per_kw"] = f[col] / f[KW].where(f[KW] > 0)
    d["export_share"] = f[EXP] / (f[IMP] + f[EXP] + 1)
    d["export_load"] = f[EXP] / (0.1 + f["new_kva_kw_load_md"].clip(lower=0))
    return d


def buyer_features(f):
    # Limit size extrapolation beyond the two densely represented kW classes.
    return pd.DataFrame({"circle": f.circle.astype(str), "month": f.month.astype(float),
                         "kw": f[KW].clip(1, 3).astype(float)})


def fit_regressor(x, y, *, buyer=False, median=False):
    reg = CatBoostRegressor(
        loss_function="MAE" if median else QUANTILES, iterations=95 if buyer else 260,
        depth=4 if buyer else 6, learning_rate=0.066 if buyer else 0.078,
        l2_leaf_reg=4, one_hot_max_size=16, random_seed=SEED,
        verbose=False, thread_count=THREADS, allow_writing_files=False,
    )
    cats = [col for col in x if x[col].dtype == object]
    return reg.fit(x, y, cat_features=cats)


def solar_curve(months):
    """Monotone fraction of demand supplied directly as generation / demand grows."""
    used = months[GEN] - months[EXP]
    demand = used + months[IMP]
    ok = (demand > 0) & (months[GEN] > 0) & (used >= 0)
    d = months.loc[ok, [ID]].copy()
    d["ratio"] = months.loc[ok, GEN] / demand[ok]
    d["share"] = used[ok] / demand[ok]
    grid = [0, .15, .30, .45, .6, .85, 1.1, 1.5, 2, 3, np.inf]
    xs, ys = [0.0], [0.0]
    for _, group in d.groupby(pd.cut(d.ratio, grid), observed=True):
        if group[ID].nunique() >= MIN_HOMES:
            ratio = float(group.ratio.median())
            # Enforce 0 <= change in direct use <= change in generation.
            ys.append(float(np.clip(group.share.median(), ys[-1], min(1, ys[-1] + ratio - xs[-1]))))
            xs.append(ratio)
    if len(xs) < 2:
        raise ValueError("Not enough independent households for the self-use curve.")
    return {"ratio": xs, "share": ys}


def band(raw, delta=0):
    out = np.asarray(raw, dtype=float).copy()
    out[:, 0] = np.minimum(out[:, 1], out[:, 0] - delta)
    out[:, 2] = np.maximum(out[:, 1], out[:, 2] + delta)
    return np.maximum(out, 0)


def correction(pred, truth):
    """Split-conformal adjustment in the model's units, training consumers only."""
    scores = np.maximum(pred[:, 0] - truth, truth - pred[:, 2])
    q = min(1, np.ceil(.80 * (len(scores) + 1)) / len(scores))
    return float(np.quantile(scores, q, method="higher"))


def split_fit(f):
    ids = np.array(sorted(f[ID].unique()))
    np.random.default_rng(SEED).shuffle(ids)
    cal = f[ID].isin(ids[:max(1, len(ids) // 5)])
    return f.loc[~cal], f.loc[cal]


def make_atlas(months):
    total = months.groupby("month")[ID].nunique()
    ms = [int(i) for i in total[total >= MIN_HOMES].index]
    locations = []
    for circle, g in months.groupby("circle"):
        counts = g.groupby("month")[ID].nunique()
        local = [int(i) for i in counts[counts >= MIN_HOMES].index]
        if len(local) and g[ID].nunique() >= MIN_HOMES:
            locations.append({"label": pretty_circle(circle), "key": circle,
                              "months": local, "homes": int(g[ID].nunique())})
    locations.sort(key=lambda obj: obj["label"])
    if not locations or not ms:
        raise ValueError("Insufficient household history to support a planner.")
    return {"locations": locations, "months": ms, "curve": solar_curve(months)}


class SolarModel:
    def __init__(self, buyer, bills, gross, meta):
        self.buyer, self.bills, self.gross, self.meta = buyer, bills, gross, meta

    @classmethod
    def train(cls, train):
        fit, cal = split_fit(train)
        months = buyer_months(fit)
        meta = make_atlas(months)
        buyer = fit_regressor(buyer_features(months), months[GEN] / months[KW], buyer=True)
        x = bill_features(fit)
        # Predict the non-exported part as a signed residual. Export may exceed the label.
        bills = fit_regressor(x, fit[GEN] - fit[EXP])
        # The utility's gross field often behaves like net billing, so learn its residual
        # separately. Never feed gross or a generation label to either prediction path.
        gross = fit_regressor(x, fit[GROSS] - (fit[IMP] - fit[EXP]).clip(lower=0), median=True)
        model = cls(buyer, bills, gross, meta)
        ca = buyer_months(cal)
        ca = ca.loc[ca.month.isin(meta["months"])]
        meta["buyer_delta"] = correction(model.yield_band(ca), (ca[GEN] / ca[KW]).to_numpy())
        exporting = cal.loc[cal[EXP] > 0]
        meta["bill_delta"] = correction(model.estimate(exporting)[0], exporting[GEN].to_numpy())
        meta["fit_homes"] = int(fit[ID].nunique())
        meta["calibration_homes"] = int(cal[ID].nunique())
        meta["buyer_homes"] = int(months[ID].nunique())
        return model

    def save(self, path: Path):
        path.mkdir(parents=True, exist_ok=True)
        for name in ("buyer", "bills", "gross"):
            getattr(self, name).save_model(str(path / f"{name}.cbm"))
        (path / "atlas.json").write_text(json.dumps(self.meta, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, path: Path):
        meta = json.loads((path / "atlas.json").read_text(encoding="utf-8"))
        regs = [CatBoostRegressor().load_model(str(path / f"{n}.cbm"))
                for n in ("buyer", "bills", "gross")]
        return cls(*regs, meta)

    def estimate(self, f):
        x = bill_features(f)
        exported = f[EXP].to_numpy(dtype=float)
        raw = self.bills.predict(x, thread_count=THREADS) + exported[:, None]
        # Without exports the median and both quantiles are often zero.
        width = np.where(exported > 0, self.meta.get("bill_delta", 0), 0)
        # Use the same 4 decimal kWh precision as the ordered CSV. CatBoost can
        # return a positive lower bound of 1e-7 kWh on a zero-generation bill.
        pred = band(raw, width).round(4)
        net = f[IMP].to_numpy() - exported
        gross = np.maximum(0, net) + self.gross.predict(x, thread_count=THREADS)
        return pred, gross, np.maximum(0, net + pred[:, 1])

    def yield_band(self, f):
        x = buyer_features(f).reset_index(drop=True)
        # Interpolate between the two common sizes to avoid arbitrary tree
        # thresholds for sparsely observed intermediate capacities.
        def response(rows):
            small = self.buyer.predict(rows.assign(kw=1.), thread_count=THREADS)
            large = self.buyer.predict(rows.assign(kw=3.), thread_count=THREADS)
            weight = (rows.kw.to_numpy()[:, None] - 1) / 2
            return small * (1 - weight) + large * weight

        raw = response(x)
        # Pool across supported locations when a circle-month has <10 homes.
        for month in x.month.unique():
            keys = [c["key"] for c in self.meta["locations"] if month in c["months"]]
            mask = x.month.eq(month) & ~x.circle.isin(keys)
            if mask.any():
                pools = keys or [c["key"] for c in self.meta["locations"]]
                raw[mask] = np.mean([response(x.loc[mask].assign(circle=k)) for k in pools], axis=0)
        return band(raw, self.meta.get("buyer_delta", 0))

    def calendar(self, location, sizes):
        """Twelve monthly scenarios. Unsupported months use a flat observed-month mean."""
        months = self.meta["months"]
        grid = pd.DataFrame([(location["key"], size, m) for size in sizes for m in months],
                            columns=["circle", KW, "month"])
        fit = self.yield_band(grid).reshape(len(sizes), len(months), 3)
        out = np.repeat(fit.mean(axis=1, keepdims=True), 12, axis=1)
        out[:, np.array(months) - 1, :] = fit
        return out * np.array(sizes)[:, None, None]
