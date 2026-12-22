"""Transparent, scenario-based decision aids for buyers. No vendor classifications."""
from __future__ import annotations

from math import isclose

from .evidence import match_twins
from .planner import Home, grid_check


def confidence(h, p, twins, months):
    """A points rubric, not a probability of household success."""
    peer_pts = 0
    if twins:
        peer_pts = round(25 * min(1, twins["homes"] / 30) * (1 if twins["scope"] == "local" else .75))
    lo, mid, hi = p["generation"]
    precision = max(0, 1 - (hi - lo) / (2 * mid)) if mid > 0 else 0
    emi = p["finance"]["emi"]
    low = p["savings"][0] / 12
    finance = min(1, low / emi) if emi > 0 else float(low > 0)
    grid = p["grid"]
    values = {
        "peers": peer_pts,
        "spread": round(25 * precision),
        "season": round(20 * len(months) / 12),
        "loan": round(20 * finance),
        "grid": 10 if grid["dt_ok"] is True and grid["roof_ok"] and grid["load_ok"] else 0,
    }
    return {"score": sum(values.values()), "parts": values,
            "feasible": bool(p["recommended"] and grid["roof_ok"] and grid["load_ok"]
                             and grid["dt_ok"] is not False)}


def economics(h: Home, options, horizon=15, case=1):
    """Cash comparison against no solar. One constant-value benefit each year."""
    if not 1 <= horizon <= 30 or case not in (0, 1, 2):
        raise ValueError("Choose a valid horizon and savings case.")
    best, best_net = 0, 0.0
    rows = []
    previous = None
    for o in options:
        size = o["size"]
        savings = o["cases"][case]
        total = o["cost"]
        net = horizon * savings - total
        ok = o["fits"] and grid_check(h, size)["dt_ok"] is not False
        if ok and net > best_net:
            best, best_net = size, net
        step = None
        if previous is not None:
            extra = total - previous["cost"]
            gain = savings - previous["cases"][case]
            step = {"cost": extra, "gain": gain, "payback": extra / gain if gain > 0 else None,
                    "value": gain * horizon - extra, "emi": o["emi"] - previous["emi"]}
        rows.append({"size": size, "eligible": ok, "value": net, "gain": savings, "step": step})
        previous = o
    return {"best": best, "net": best_net, "rows": rows, "horizon": horizon, "case": case}


def decode(h, generation, savings):
    """Invert the annual two-rate energy equation, including equal/reversed rates."""
    demand = h.demand * 12
    usable = min(generation, demand)
    at_zero = generation * h.credit
    at_cap = at_zero + usable * (h.rate - h.credit)
    low, high = sorted((at_zero, at_cap))
    within = low - .005 <= savings <= high + .005
    unique = generation > 0 and not isclose(h.rate, h.credit, abs_tol=1e-9, rel_tol=0)
    required = (savings - at_zero) / (h.rate - h.credit) if unique else None
    return {
        "range": [low, high], "possible": within, "required": required,
        "share": None if required is None else required * 100 / generation,
        "demandShare": None if required is None else required * 100 / demand,
        "maxUse": usable, "gap": max(0.0, savings - high, low - savings),
    }


def describe(model, profiles, home, result):
    twins = match_twins(profiles, home, result["kw"])
    return {"twins": twins, "confidence": confidence(home, result, twins, model.meta["months"]),
            "economics": economics(home, result["options"])}
