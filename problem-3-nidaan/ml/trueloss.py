"""TrueLoss: billed energy in a month mixes this month's and last month's supply. Fit the mix, keep the median, and
one-off catch-up bills stop hiding (or faking) loss.  billed_t = efficiency * ((1-lag)*input_t + lag*input_{t-1})"""
import numpy as np
GRID = np.linspace(0, 1, 11)


def pairs(mi, x, b):
    j = np.flatnonzero((np.diff(mi) == 1) & (x[1:] > 0) & (x[:-1] > 0)); return x[j + 1], x[j], b[j + 1]


def fit(x, p, b):
    best = None
    for l in GRID:
        q = b / ((1 - l) * x + l * p); m = np.median(q); s = np.abs(q - m).mean() + .002 * l   # tiny preference for no lag
        if best is None or s < best[0]: best = (s, l, m)
    return best[1], best[2]


def trueloss(mi, x, b):
    x, p, b = pairs(np.asarray(mi), np.asarray(x, float), np.asarray(b, float))
    if len(x) < 4: return None
    l, e = fit(x, p, b); return {"lag": float(l), "loss": float(np.clip(1 - e, 0, 1))}


def lag_test(d):
    """Honest check on real bills: hide each feeder's last month, predict its billed energy, compare with simpler rules."""
    E = {"raw_last_month": [], "cumulative": [], "trueloss": []}; Y = []
    for _, g in d.sort_values("mi").groupby("feeder_mask_id"):
        x, p, b = pairs(g.mi.values, g.input_energy_kwh.fillna(0).values, g.billed_energy_kwh.fillna(0).values)
        if len(x) < 5: continue
        l, e = fit(x[:-1], p[:-1], b[:-1]); Y.append(b[-1])
        for k, v in [("raw_last_month", b[-2] / x[-2] * x[-1]), ("cumulative", b[:-1].sum() / x[:-1].sum() * x[-1]), ("trueloss", e * ((1 - l) * x[-1] + l * p[-1]))]: E[k].append(abs(v - b[-1]))
    return {"feeders": len(Y), **{k: round(float(np.sum(v) / max(np.sum(Y), 1)), 4) for k, v in E.items()}}
