"""Local-only I/O. Read only the named Parquet files, never extract a ZIP."""
from __future__ import annotations

import io
import os
import zipfile
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
TABLE = "rooftop_solar_monthly.parquet"
GEN = "tot_sol_gen_units_kwh"
GROSS = "gross_cons_units"
IMP = "tot_imp_units_kwh"
EXP = "tot_exp_units_kwh"
KW = "sol_inst_pack"
ID = "cons_code"
POST = "pstng_date_new"
METER = "gen_sol_met_date"
NET = "net_sol_met_date"
SPLITS = ("train", "val", "test")
REQUIRED = [ID, "circle", "ucrate_cat", "phase_supply_type", KW, POST, NET, METER,
            IMP, EXP, "new_kva_kw_load_md", "bill_load", "sanc_load", "volt_lvl"]


def external(path: Path | str) -> Path:
    path = Path(path).expanduser().resolve()
    if path == ROOT or ROOT in path.parents:
        raise ValueError("Keep utility inputs, predictions and model files outside the project folder.")
    return path


def store_dir() -> Path:
    return external(os.getenv("SURYA_HOME") or Path.home() / ".surya-satya" / "ps05-v2")


def read_split(src: str | Path, split: str) -> pd.DataFrame:
    if split not in SPLITS:
        raise ValueError("Expected train, val or test.")
    src = external(src)
    if not src.exists():
        raise FileNotFoundError(f"Cannot find the dataset at {src}")
    if src.is_file() and src.suffix.lower() == ".zip":
        with zipfile.ZipFile(src) as z:
            files = [n for n in z.namelist() if n.split("/")[-2:] == [split, TABLE]]
            if len(files) != 1:
                raise ValueError(f"Expected exactly one {split}/{TABLE} in the archive.")
            frame = pd.read_parquet(io.BytesIO(z.read(files[0])))
    else:
        if src.is_dir() and (src / "statement_5").is_dir():
            src = src / "statement_5"
        path = external(src / split / TABLE if src.is_dir() else src)
        frame = pd.read_parquet(path)
    labels = [GEN, GROSS] if split != "test" else []
    cols = REQUIRED + labels
    missing = set(cols).difference(frame.columns)
    if missing:
        raise ValueError(f"{split} is missing columns {sorted(missing)}")
    # Exact allowlist also drops gross and both target columns from any test file.
    frame = frame[cols].reset_index(drop=True).copy()
    for key in (POST, METER, NET):
        frame[key] = pd.to_datetime(frame[key], errors="coerce")
    if frame.empty or frame[ID].isna().any() or frame[labels].isna().any().any():
        raise ValueError(f"Empty {split}, missing consumer keys or incomplete labels.")
    return frame


def check_split(frames: dict[str, pd.DataFrame]) -> None:
    seen = set()
    for name, f in frames.items():
        keys = set(f[ID])
        if seen.intersection(keys):
            raise ValueError(f"Overlapping consumers in {name}. Refusing to score.")
        seen.update(keys)
