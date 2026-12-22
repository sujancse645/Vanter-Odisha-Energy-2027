"""Local UI and typed inference endpoints. No identity, document or bill storage."""
from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .data import EXP, IMP, KW, METER, NET, POST, store_dir
from .decisions import decode, describe, economics
from .models import SolarModel
from .planner import Form, Home, location_for, plan

STATIC = Path(__file__).parent / "static"


class Comparison(Form):
    home: Home
    horizon: int = Field(ge=1, le=30)
    case: int = Field(ge=0, le=2)


class Quote(Form):
    home: Home
    generation: float = Field(ge=0, le=200000)
    savings: float = Field(ge=0, le=5000000)


class Bill(Form):
    circle: str = Field(min_length=1, max_length=80)
    size: float = Field(ge=0, le=10)
    imported: float = Field(ge=0, le=100000)
    exported: float = Field(ge=0, le=100000)
    month: int = Field(ge=1, le=12)
    age: int = Field(ge=-365, le=3650)
    load: float = Field(gt=0, le=100)


def create_app(path=None):
    @asynccontextmanager
    async def lifespan(app):
        home = path or store_dir()
        try:
            app.state.model = SolarModel.load(home)
            app.state.evidence = json.loads((home / "evidence.json").read_text(encoding="utf-8"))
            app.state.metrics = json.loads((home / "metrics.json").read_text(encoding="utf-8"))
        except FileNotFoundError as exc:
            raise RuntimeError("Run reproduce.py --data PATH before starting the server.") from exc
        yield

    app = FastAPI(title="SuryaSatya AI", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])

    @app.middleware("http")
    async def local_only(request, call_next):
        if request.method == "POST" and request.headers.get("content-type", "").split(";")[0] != "application/json":
            return JSONResponse({"detail": "Send JSON only."}, status_code=415)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
            "object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(ValueError)
    async def invalid_value(request, error):
        return JSONResponse({"detail": "Choose a supported circle and check the input values."}, status_code=422)

    @app.get("/")
    def index():
        return FileResponse(STATIC / "index.html")

    @app.get("/api/model")
    def summary():
        meta = app.state.model.meta
        return {"replay": app.state.evidence["replay"],
                "locations": [{k: c[k] for k in ("label", "months", "homes")} for c in meta["locations"]],
                "months": meta["months"], "buyer_homes": meta["buyer_homes"],
                "fit_homes": meta["fit_homes"], "calibration_homes": meta["calibration_homes"],
                "metrics": app.state.metrics, "defaults": Home(circle=meta["locations"][0]["label"]).model_dump()}

    @app.post("/api/plan")
    def scenario(inputs: Home):
        result = plan(app.state.model, inputs)
        result["insights"] = describe(app.state.model, app.state.evidence["profiles"], inputs, result)
        return result

    @app.post("/api/economics")
    def compare(query: Comparison):
        options = plan(app.state.model, query.home)["options"]
        return economics(query.home, options, query.horizon, query.case)

    @app.post("/api/quote")
    def quote(query: Quote):
        result = scenario(query.home)
        return {"plan": result, "decoder": decode(query.home, query.generation, query.savings)}

    @app.post("/api/estimate")
    def reconstruct(bill: Bill):
        loc = location_for(app.state.model, bill.circle)
        # Household example, synthetic posting day and single-phase load assumptions.
        posted = date(2026, bill.month, 25)
        meter = posted - timedelta(days=bill.age)
        x = pd.DataFrame([{
            "circle": loc["key"], KW: bill.size, IMP: bill.imported, EXP: bill.exported,
            POST: pd.Timestamp(posted), METER: pd.Timestamp(meter), NET: pd.Timestamp(meter),
            "ucrate_cat": "DOM_OTH", "phase_supply_type": "1Ph", "volt_lvl": .23,
            "new_kva_kw_load_md": bill.load, "bill_load": bill.load, "sanc_load": bill.load,
        }])
        gen, gross, use = app.state.model.estimate(x)
        return {"generation": gen[0].tolist(), "gross": float(gross[0]),
                "balance": float(use[0]), "inconsistent": bool(gen[0, 1] < bill.exported)}

    app.mount("/static", StaticFiles(directory=STATIC), name="static")
    return app
