"""Synthetic unit checks plus local integration checks when trained artifacts exist."""
import os
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from surya.data import (EXP, GEN, GROSS, ID, IMP, KW, METER, NET, POST,
                        check_split, external, read_split, store_dir)
from surya.evaluation import baseline, predict_table
from surya.models import SolarModel, band, bill_features, buyer_features, buyer_months
from surya.planner import Home, annuity, direct_use, grid_check, plan
from surya.web import create_app


class DummySolar:
    meta = {
        "locations": [{"label": "Example", "months": [6, 7]}],
        "months": [6, 7, 8],
        "curve": {"ratio": [0, 1, 2], "share": [0, .4, .5]},
    }

    @staticmethod
    def calendar(loc, sizes):
        return np.ones((len(sizes), 12, 3)) * np.array(sizes)[:, None, None] * [70, 100, 130]


def inputs(**changes):
    return Home(**{"circle": "Example", "demand": 300, **changes})


def test_plan_conservation_and_sizing():
    result = plan(DummySolar(), inputs())
    assert result["recommended"] == 3
    assert result["generation"] == [2520, 3600, 4680]
    assert result["months"][7]["source"] == "pooled"
    assert result["months"][0]["source"] == "projected"
    assert result["savings"][1] == 1440 * 6 + 2160 * 3
    for m in result["months"]:
        assert m["direct"] + m["export"] == m["generation"][1]
        assert m["direct"] + m["import"] == 300


def test_capacity_and_grid_limits():
    assert plan(DummySolar(), inputs(roof=250))["recommended"] == 2.5
    assert plan(DummySolar(), inputs(load=1.4))["recommended"] == 1
    assert plan(DummySolar(), inputs(roof=80))["recommended"] is None
    assert not plan(DummySolar(), inputs(size=4, load=2))["grid"]["load_ok"]
    assert grid_check(inputs(), 3)["dt_ok"] is None
    grid = grid_check(inputs(transformer=20, connected=12), 3)
    assert grid["free"] == 1.5 and grid["remaining"] == -1.5 and not grid["dt_ok"]


def test_finance_and_outage_edges():
    assert annuity(12000, 0, 1) == 1000
    assert annuity(12000, 12, 1) == pytest.approx(1066.185, abs=.01)
    shut = plan(DummySolar(), inputs(downtime=360, size=3))
    assert shut["savings"] == [0, 0, 0] and shut["finance"]["payback"] is None
    assert shut["lost"] == 3600 and shut["lost_value"] == 15120
    no_debt = plan(DummySolar(), inputs(support=999999))
    assert no_debt["finance"]["emi"] == no_debt["finance"]["net"] == 0
    x = np.array([0, .1, .8, 1, 4, 12])
    used = direct_use(x, 1, DummySolar.meta["curve"])
    assert np.all((used >= 0) & (used <= x) & (used <= 1))


def test_invalid_assumptions_and_unknown_circle():
    for params in ({"demand": 0}, {"rate": -1}, {"interest": float("nan")},
                   {"finance": 101}, {"size": 12}, {"downtime": 361}):
        with pytest.raises(ValidationError):
            inputs(**params)
    with pytest.raises(ValueError):
        plan(DummySolar(), inputs(circle="Unknown"))


def test_safeguards():
    with pytest.raises(ValueError):
        external(Path(__file__).parent / "file.csv")
    with pytest.raises(ValueError):
        check_split({"train": pd.DataFrame({ID: ["a"]}), "val": pd.DataFrame({ID: ["a"]})})
    q = band([[-5, -1, 7], [5, 3, 2]])
    assert np.all(q >= 0) and np.all(np.diff(q, axis=1) >= 0)


def test_feature_contracts_and_calendar():
    f = pd.DataFrame({
        "circle": "Example", "ucrate_cat": "DOM_OTH", "phase_supply_type": "1Ph",
        ID: ["a"] * 3, KW: 2, GEN: [0, 20, 80], GROSS: [10, 11, 12],
        "tot_sol_gen_units_kvh": 99, IMP: 8, EXP: 1,
        "sanc_load": 2, "bill_load": 3, "volt_lvl": .23, "new_kva_kw_load_md": 2,
        METER: pd.NaT, NET: pd.Timestamp("2026-05-15"),
        POST: pd.to_datetime(["2026-04-01", "2026-07-02", "2026-07-30"]),
    })
    x = bill_features(f)
    assert not {ID, GEN, GROSS, "tot_sol_gen_units_kvh"}.intersection(x)
    assert np.isfinite(x["age"]).all()
    month = buyer_months(f)
    assert len(month) == 1 and month[GEN].iloc[0] == 100
    assert set(buyer_features(month)) == {"circle", "month", "kw"}
    assert baseline(month, month, prospective=True)[0] == 100


@pytest.mark.skipif(not (store_dir() / "metrics.json").exists(), reason="Run reproduce.py first")
def test_local_app_and_real_models():
    with TestClient(create_app()) as client:
        assert client.get("/").status_code == 200
        meta = client.get("/api/model").json()
        assert "cons_code" not in str(meta)
        for loc in meta["locations"]:
            h = {"circle": loc["label"]}
            result = client.post("/api/plan", json=h)
            assert result.status_code == 200 and result.headers["Cache-Control"] == "no-store"
            resp = result.json()
            assert len(resp["months"]) == 12
            assert sorted(resp["generation"]) == resp["generation"]
            assert sorted(resp["savings"]) == resp["savings"]
            assert resp["direct"] + resp["export"] == pytest.approx(resp["generation"][1])
            bill = dict(h, month=8, imported=160, exported=120, size=3, age=60, load=3)
            r = client.post("/api/estimate", json=bill)
            assert r.status_code == 200 and r.json()["generation"][1] > 0
        assert client.post("/api/plan", json={"circle": "invalid"}).status_code == 422
        assert client.post("/api/plan", json={**h, "credit": -1}).status_code == 422
        assert client.post("/api/plan", content="{}").status_code == 415
        assert client.get("/api/model", headers={"host": "example.org"}).status_code == 400


@pytest.mark.skipif(not os.getenv("SURYA_DATA") or not (store_dir() / "metrics.json").exists(),
                    reason="Train first and set SURYA_DATA for the batch check")
def test_all_test_rows_in_order():
    test = read_split(os.environ["SURYA_DATA"], "test")
    assert not {GEN, GROSS, "tot_sol_gen_units_kvh"}.intersection(test)
    p = predict_table(SolarModel.load(store_dir()), test)
    assert p.row_number.tolist() == list(range(1, len(test) + 1))
    assert np.isfinite(p.to_numpy()).all() and ID not in p
    assert (p.generation_p10_kwh <= p[GEN]).all() and (p[GEN] <= p.generation_p90_kwh).all()
    csv = store_dir() / "predictions.csv"
    if csv.exists():
        pd.testing.assert_frame_equal(pd.read_csv(csv), p, check_dtype=False)
