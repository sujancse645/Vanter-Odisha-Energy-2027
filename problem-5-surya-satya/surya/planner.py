"""Transparent household scenarios. None of the prices or grid limits are official."""
from __future__ import annotations

from math import expm1, floor, log1p

import numpy as np
from pydantic import BaseModel, ConfigDict, Field


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Home(Form):
    circle: str = Field(min_length=1, max_length=80)
    demand: float = Field(default=280, ge=10, le=5000)
    roof: float = Field(default=450, ge=0, le=20000)
    load: float = Field(default=5, ge=0, le=200)
    rate: float = Field(default=6, ge=0, le=50)
    credit: float = Field(default=3, ge=0, le=50)
    cost: float = Field(default=55000, ge=1000, le=500000)
    support: float = Field(default=0, ge=0, le=2500000)
    finance: float = Field(default=70, ge=0, le=100)
    interest: float = Field(default=7, ge=0, le=40)
    years: int = Field(default=7, ge=1, le=30)
    downtime: float = Field(default=0, ge=0, le=360)
    area_per_kw: float = Field(default=100, ge=30, le=300)
    size: float | None = Field(default=None, ge=1, le=5)
    transformer: float | None = Field(default=None, gt=0, le=100000)
    connected: float = Field(default=0, ge=0, le=100000)
    factor: float = Field(default=0.9, gt=0, le=1)
    threshold: float = Field(default=75, ge=1, le=100)


def annuity(principal: float, interest: float, years: int):
    r, n = interest / 1200, years * 12
    if r == 0:
        return principal / n
    return principal * r / -expm1(-n * log1p(r))


def loan_terms(h: Home, kw, savings):
    cost = h.cost * kw
    net = max(0, cost - h.support)
    loan = net * h.finance / 100
    emi = annuity(loan, h.interest, h.years)
    return {
        "cost": cost, "net": net, "support": min(cost, h.support),
        "principal": loan, "upfront": net - loan, "emi": emi,
        "total_interest": max(0, emi * 12 * h.years - loan),
        "margin": savings[0] / 12 - emi, "median_margin": savings[1] / 12 - emi,
        "payback": net / savings[1] if savings[1] > 0 else None,
    }


def grid_check(h, kw):
    limit = None if h.transformer is None else h.transformer * h.factor * h.threshold / 100
    free = None if limit is None else limit - h.connected
    return {"limit": limit, "free": free, "remaining": None if free is None else free - kw,
            "roof_ok": kw * h.area_per_kw <= h.roof, "load_ok": kw <= h.load,
            "dt_ok": None if free is None else free >= kw, "area": kw * h.area_per_kw}


def direct_use(production, demand, curve):
    fraction = np.interp(production / demand, curve["ratio"], curve["share"])
    return np.minimum(np.minimum(demand, production), fraction * demand)


def location_for(model, label):
    for loc in model.meta["locations"]:
        if loc["label"] == label:
            return loc
    raise ValueError("Choose a supported electricity circle.")


def plan(model, h: Home):
    loc = location_for(model, h.circle)
    roof_limit = h.roof / h.area_per_kw
    max_kw = min(5, floor(2 * min(roof_limit, h.load)) / 2)
    sizes = [i / 2 for i in range(2, 11)]
    if h.size is not None and h.size not in sizes:
        sizes = sorted([*sizes, h.size])
    yields = model.calendar(loc, sizes)
    adjusted = yields * (1 - h.downtime / 360)
    direct = direct_use(adjusted, h.demand, model.meta["curve"])
    export = adjusted - direct
    savings = h.rate * direct + h.credit * export
    annual = adjusted.sum(axis=1)
    money = savings.sum(axis=1)
    available = [i for i, kw in enumerate(sizes) if kw <= max_kw and (kw * 2).is_integer()]
    best = None
    if available and annual[:, 1].max() > 0:
        best = min(available, key=lambda i: abs(annual[i, 1] - h.demand * 12))
    recommended = sizes[best] if best is not None else None
    # If no size fits, return a clearly flagged 1 kW comparison only.
    kw = h.size if h.size is not None else recommended or 1.0
    i = sizes.index(kw)
    terms = loan_terms(h, kw, money[i])
    grid = grid_check(h, kw)
    months = []
    for j in range(12):
        source = ("local" if j + 1 in loc["months"] else
                  "pooled" if j + 1 in model.meta["months"] else "projected")
        months.append({
            "month": j + 1, "source": source, "generation": adjusted[i, j].tolist(),
            "savings": savings[i, j].tolist(), "direct": direct[i, j, 1],
            "export": export[i, j, 1], "import": h.demand - direct[i, j, 1],
        })
    return {
        "kw": kw, "recommended": recommended, "limit": max(0, max_kw),
        "grid": grid, "finance": terms, "months": months,
        "generation": annual[i].tolist(), "savings": money[i].tolist(),
        "direct": direct[i, :, 1].sum(), "export": export[i, :, 1].sum(),
        "coverage": annual[i, 1] / (12 * h.demand) * 100,
        "lost": yields[i, :, 1].sum() - annual[i, 1],
        "lost_value": float(np.sum(
            direct_use(yields[i, :, 1], h.demand, model.meta["curve"]) * (h.rate - h.credit)
            + yields[i, :, 1] * h.credit) - money[i, 1]),
        "options": [{"size": s, "fits": s <= max_kw, "kwh": annual[k, 1],
                     "cases": money[k].tolist(), "emi": loan_terms(h, s, money[k])["emi"],
                     "savings": money[k, 1], "cost": max(0, s * h.cost - h.support)}
                    for k, s in enumerate(sizes) if (s * 2).is_integer()],
    }
