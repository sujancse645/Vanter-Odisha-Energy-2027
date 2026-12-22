"""Cohort boundaries, rate arithmetic, guardrails and API regression checks."""
import json
import os
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from surya.data import EXP, GEN, ID, IMP, KW, METER, NET, POST, read_split, store_dir
from surya.decisions import confidence, decode, economics
from surya.evidence import histories, match_twins, replay, twin_profiles
from surya.planner import Home
from surya.web import create_app


def bills(homes=12):
    rows = []
    for i in range(homes):
        for month in (1, 2, 3, 4, 5, 6, 7, 8):
            rows.append({ID: f"example_{i}", POST: pd.Timestamp(2026, month, 20),
                         NET: pd.Timestamp(2026, 5, 1), METER: pd.Timestamp(2026, 5, 8),
                         "circle": "Here", "ucrate_cat": "DOM_OTH", KW: 3,
                         IMP: 300 if month < 5 else 120, EXP: 0 if month < 5 else 80,
                         GEN: 0 if month < 5 else 200})
    return pd.DataFrame(rows)


class Example:
    meta = {"months": [6, 7, 8], "curve": {"ratio": [0, 1], "share": [0, .5]}}

    @staticmethod
    def yield_band(x):
        assert set(x.columns) == {"circle", "month", KW}
        return np.tile([50, 60, 70], (len(x), 1))


def test_pre_and_post_dates_and_independent_totals():
    f = bills()
    after = histories(f, [6, 7, 8], clean_flows=True)
    assert len(after) == 36 and (after.before == 300).all()
    assert histories(f[f[POST].dt.month != 3], [6, 7, 8], clean_flows=True).empty
    assert histories(f, [7], clean_flows=True).empty
    r = replay(Example(), f)[0]
    assert r["mae"] == 20 and r["coverage"] == 100 and r["energy"]["used"] == 120
    f.loc[f[POST].dt.month == 7, EXP] = 300
    again = replay(Example(), f)[0]
    assert again["energy"]["rows"] == 24
    assert again["rows"] == 36 and again["estimate"] == r["estimate"]
    assert replay(Example(), bills(9)) == []


def test_cohort_suppression_and_scope():
    profiles = twin_profiles(bills(), [6, 7, 8])
    assert ID not in json.dumps(profiles) and "example_" not in json.dumps(profiles)
    h = Home(circle="Here", demand=300)
    same = match_twins(profiles, h, 3)
    assert same["scope"] == "local" and same["share"][1] == 60
    assert same["benefit"][1] == 120 * h.rate + 80 * h.credit
    assert match_twins(profiles[:9], h, 3) is None
    assert match_twins(profiles, h, 5) is None
    assert match_twins(profiles, Home(circle="Here", demand=600), 3) is None
    profiles[0]["circle"] = "Elsewhere"
    assert match_twins(profiles[:10], h, 3)["scope"] == "pooled"


def test_economics_and_constraints():
    options = [
        {"size": 1., "fits": True, "cost": 10000, "cases": [500, 1200, 2000], "emi": 200},
        {"size": 1.5, "fits": True, "cost": 15000, "cases": [600, 1600, 3200], "emi": 300},
    ]
    h = Home(circle="Here")
    result = economics(h, options, 10, 1)
    assert result["best"] == 1 and result["net"] == 2000
    assert result["rows"][1]["step"]["payback"] == 12.5
    assert result["rows"][1]["step"]["value"] == -1000
    assert economics(h, options, 10, 0)["best"] == 0
    assert economics(h, options, 10, 2)["best"] == 1.5
    h = Home(circle="Here", transformer=2)
    assert economics(h, options, 10, 2)["best"] == 1
    with pytest.raises(ValueError):
        economics(h, options, 0, 1)


def test_promise_inversion_and_special_rates():
    h = Home(circle="Here")
    d = decode(h, 4200, 21500)
    assert d["possible"] and d["share"] == pytest.approx(70.6349206)
    assert d["required"] == pytest.approx(2966.66666)
    assert not decode(h, 4200, 24000)["possible"]  # limited by annual consumption
    assert not decode(h, 0, 1)["possible"]
    assert decode(h, 0, 0)["share"] is None
    fixed = Home(circle="Here", rate=3, credit=3)
    assert decode(fixed, 100, 300)["share"] is None
    assert not decode(fixed, 100, 100)["possible"]
    reversed_rates = Home(circle="Here", rate=2, credit=5)
    assert decode(reversed_rates, 100, 350)["share"] == 50


def test_confidence_is_a_checklist():
    p = {"generation": [2200, 3000, 3800], "savings": [12000, 16000, 21000],
         "grid": {"dt_ok": None, "roof_ok": True, "load_ok": True},
         "finance": {"emi": 2000}, "recommended": 3.0}
    c = confidence(None, p, None, [6, 7, 8, 9])
    assert c["parts"] == {"peers": 0, "season": 7, "spread": 18, "loan": 10, "grid": 0}
    p["grid"]["dt_ok"] = False
    assert not confidence(None, p, None, [])["feasible"]
    p["grid"]["dt_ok"] = True
    p["finance"]["emi"] = 0
    p["generation"] = [3000] * 3
    assert confidence(None, p, {"scope": "local", "homes": 45}, range(12))["score"] == 100


@pytest.mark.skipif(not (store_dir() / "evidence.json").is_file(), reason="Train before integration tests")
def test_insight_endpoints():
    with TestClient(create_app()) as c:
        data = c.get("/api/model").json()
        assert data["replay"] and "profiles" not in data and ID not in json.dumps(data)
        for group in data["replay"]:
            assert group["homes"] >= 10
            assert all(m["homes"] >= 10 for m in group["monthly"])
        h = data["defaults"]
        for loc in data["locations"]:
            payload = {**h, "circle": loc["label"]}
            p = c.post("/api/plan", json=payload).json()
            i = p["insights"]
            assert 0 <= i["confidence"]["score"] <= 100
            assert i["twins"] is None or i["twins"]["homes"] >= 10
            assert "profiles" not in json.dumps(p)
        econ = c.post("/api/economics", json={"home": h, "horizon": 10, "case": 1})
        assert len(econ.json()["rows"]) == 9
        assert c.post("/api/economics", json={"home": h, "horizon": 31, "case": 1}).status_code == 422
        assert c.post("/api/quote", json={"home": h, "generation": -1, "savings": 123}).status_code == 422
        assert c.post("/api/quote", json={"home": h, "generation": 4200, "savings": 21500}).json()["decoder"]["possible"]


@pytest.mark.skipif(not os.getenv("SURYA_DATA") or not (store_dir() / "evidence.json").is_file(),
                    reason="Set SURYA_DATA after training")
def test_matching_index_uses_only_train():
    stored = json.loads((store_dir() / "evidence.json").read_text())
    atlas = json.loads((store_dir() / "atlas.json").read_text())
    rebuilt = twin_profiles(read_split(os.environ["SURYA_DATA"], "train"), atlas["months"])
    assert stored["profiles"] == rebuilt
