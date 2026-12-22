"""SAMADHAAN AI feature pipeline (Problem 6). Uses intake fields only, so the same code scores the hidden test.
Burst features count complaints in the same section / sub-division / division in time windows, from the
intake stream of all splits (no targets involved)."""
import os
import numpy as np
import pandas as pd

DATA_DIR = os.environ.get("DATA_DIR", os.path.join(os.path.dirname(__file__), "..", "data", "statement_6"))
INTAKE = ["complaint_id", "complaint_date", "complaint_time", "source", "circle_name", "division_name",
          "sub_division_name", "section_name", "segment_rural_urban", "category"]
TYPES = ["No Power Supply-Individual", "No Power Supply-Area", "Supply Issues", "Meter Management",
         "Billing Matters", "Emergency", "Meter Reading"]
OFFICE_OF = {"Billing Matters": "Billing Group", "Meter Reading": "Billing Group", "Meter Management": "Meter Management Group"}
SAFETY_TYPES = {"Emergency"}
CAT_COLS = ["source", "circle_name", "division_name", "sub_division_name", "section_name", "segment_rural_urban", "category"]
# past windows (real time) and a short forward window used only by the 30-minute re-triage mode
PAST = [("15m", 900), ("1h", 3600), ("3h", 10800), ("24h", 86400)]
FWD = [("f30m", 1800)]


def load(split):
    return pd.read_parquet(os.path.join(DATA_DIR, split, "complaints.parquet"))


def ts(df, dcol, tcol):
    return pd.to_datetime(df[dcol].dt.strftime("%Y-%m-%d") + " " + df[tcol].astype(str), errors="coerce")


def _window_counts(t, keys, secs, forward=False):
    """For each row, number of OTHER rows with the same key within secs before (or after) it."""
    out = np.zeros(len(t), dtype=np.float32)
    order = np.lexsort((t, keys))
    t_s, k_s = t[order], keys[order]
    bounds = np.flatnonzero(np.r_[True, k_s[1:] != k_s[:-1], True])
    res = np.empty(len(t), dtype=np.float32)
    for a, b in zip(bounds[:-1], bounds[1:]):
        tt = t_s[a:b]
        if forward:
            res[a:b] = np.searchsorted(tt, tt + secs, side="right") - np.arange(len(tt)) - 1
        else:
            res[a:b] = np.arange(len(tt)) - np.searchsorted(tt, tt - secs, side="left")
    out[order] = res
    return out


def _gap(t, keys, prev=True):
    order = np.lexsort((t, keys)); t_s, k_s = t[order], keys[order]
    same = np.r_[False, k_s[1:] == k_s[:-1]] if prev else np.r_[k_s[1:] == k_s[:-1], False]
    g = np.full(len(t), 7 * 86400.0)
    if prev:
        d = np.r_[np.nan, np.diff(t_s)]
    else:
        d = np.r_[np.diff(t_s), np.nan]
    g_s = np.where(same, d, 7 * 86400.0)
    g[order] = np.minimum(g_s, 7 * 86400.0)
    return np.log1p(g / 60.0)


def build_stream(frames):
    """frames: list of DataFrames (any split). Returns intake stream with burst features, indexed like the input concat."""
    s = pd.concat([f[INTAKE] for f in frames], ignore_index=True)
    s["t0"] = ts(s, "complaint_date", "complaint_time")
    t = s.t0.astype("datetime64[s]").astype("int64").to_numpy()
    for lvl, col in [("sec", "section_name"), ("sub", "sub_division_name"), ("div", "division_name")]:
        keys = pd.factorize(s[col])[0]
        for name, secs in PAST:
            s[f"b_{lvl}_{name}"] = _window_counts(t, keys, secs)
        for name, secs in FWD:
            s[f"b_{lvl}_{name}"] = _window_counts(t, keys, secs, forward=True)
        if lvl == "sec":
            s["gap_prev_sec"] = _gap(t, keys, True)
            s["gap_next_sec"] = _gap(t, keys, False)
    # same section and channel (repeat calls through one channel)
    keys = pd.factorize(s.section_name + "|" + s.source)[0]
    s["b_secsrc_1h"] = _window_counts(t, keys, 3600)
    # how unusual is the section's last hour, vs its own typical hourly rate
    days = max(1.0, (t.max() - t.min()) / 86400)
    rate = s.groupby("section_name").section_name.transform("size") / (days * 24)
    s["b_sec_1h_ratio"] = (s.b_sec_1h / rate.clip(lower=0.05)).astype(np.float32)
    s["b_sec_share_div_1h"] = (s.b_sec_1h / (s.b_div_1h + 1)).astype(np.float32)
    s["hour"] = s.t0.dt.hour + s.t0.dt.minute / 60
    s["dow"] = s.t0.dt.dayofweek
    s["night"] = ((s.t0.dt.hour >= 22) | (s.t0.dt.hour < 6)).astype(int)
    return s


def add_priors(df, hist, smoothing=50):
    """Smoothed historical type mix by section and by (source, segment): target encoding from `hist` only."""
    out = {}
    glob = hist.complaint_type.value_counts(normalize=True)
    for key, name in [(["section_name"], "sec"), (["source", "segment_rural_urban"], "srcseg"), (["source", "section_name"], "srcsec")]:
        cnt = hist.groupby(key).size().rename("n")
        mix = pd.crosstab([hist[k] for k in key], hist.complaint_type)
        for ty in TYPES:
            if ty not in mix: mix[ty] = 0
        enc = (mix[TYPES].add(glob.reindex(TYPES).fillna(0) * smoothing, axis=1)).div(cnt + smoothing, axis=0)
        enc.columns = [f"p_{name}_{i}" for i in range(len(TYPES))]
        j = df[key].merge(enc, left_on=key, right_index=True, how="left")
        for c in enc.columns:
            out[c] = j[c].fillna(glob.reindex(TYPES).fillna(0).iloc[int(c.rsplit("_", 1)[1])]).to_numpy(np.float32)
    return pd.DataFrame(out, index=df.index)


BURST = [f"b_{l}_{n}" for l in ["sec", "sub", "div"] for n, _ in PAST] + ["gap_prev_sec", "b_secsrc_1h", "b_sec_1h_ratio", "b_sec_share_div_1h"]
FWD_FEATS = [f"b_{l}_{n}" for l in ["sec", "sub", "div"] for n, _ in FWD] + ["gap_next_sec"]
BASE = CAT_COLS + ["hour", "dow", "night"]


def feature_list(mode="realtime"):
    pri = [f"p_{n}_{i}" for n in ["sec", "srcseg", "srcsec"] for i in range(len(TYPES))]
    return BASE + BURST + pri + (FWD_FEATS if mode == "retriage" else [])
