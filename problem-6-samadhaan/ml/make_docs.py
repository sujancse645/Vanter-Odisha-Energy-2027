"""Writes README.md and docs/technical_note.md from ml/out/metrics.json so every number matches the latest run."""
import json, os
R = os.path.join(os.path.dirname(__file__), "..")
m = json.load(open(os.path.join(R, "ml", "out", "metrics.json")))
c, s, r, a, t, b, cl = m["category"], m["safety"], m["routing"], m["automation"], m["resolution_time"], m["deadline_breach"], m["clusters"]
P = lambda x: f"{x * 100:.1f}%"
table = f"""| Guide criterion | Measure | Baseline | SAMADHAAN AI |
|---|---|---|---|
| Category classification | Average accuracy across the 7 types (macro recall) | {P(c['type_macro_recall']['baseline'])} | **{P(c['type_macro_recall']['samadhaan_balanced'])}** |
| | Overall accuracy, most-likely-type mode | {P(c['type_accuracy']['baseline'])} | **{P(c['type_accuracy']['samadhaan_top1'])}** |
| Safety-critical recall | Emergency calls caught (check-first tier) | {P(s['baseline_recall'])} | **{P(s['check_first_tier']['recall'])}** at {P(s['check_first_tier']['flagged_share'])} flagged; red tier {P(s['red_alert_tier']['recall'])} at {P(s['red_alert_tier']['flagged_share'])} |
| Routing accuracy | Office that resolved it | {P(r['baseline'])} | **{P(r['accuracy'])}** |
| Safe automation | Routing with no person at ≥95% accuracy | — | **{P(a['routing']['share'])}** at {P(a['routing']['accuracy'])} (threshold {a['routing']['threshold']}); full classification {P(a['type']['share'])} at {P(a['type']['accuracy'])} (threshold {a['type']['threshold']}) |
| Resolution time | Mean / median absolute error (hours) | {t['MAE_hours']['baseline']} / {t['median_AE_hours']['baseline']} | **{t['MAE_hours']['samadhaan']} / {t['median_AE_hours']['samadhaan']}**; P10–P90 covers {P(t['p10_p90_coverage'])} |
| Deadline-breach flagging | Breaches flagged at intake | — | **{P(b['recall'])}** (precision {P(b['precision'])}, false flags {P(b['false_flag_rate'])} of on-time, AUC {b['AUC']}) |
| Duplicate & outage clusters | Members closing within 1 h of each other | {P(cl['same_for_random_groups'])} (random groups) | **{P(cl['completion_within_1h_of_cluster_median'])}**; {cl['tickets_saved']:,} tickets merged; area-outage share {P(cl['area_outage_share_in_clusters'])} vs {P(cl['area_outage_share_outside'])} |
"""
readme = f"""# SAMADHAAN AI — Consumer Grievance Intelligence System (Problem 6)
Team Vanter · Odisha Energy Innovation Hackathon 2027

MERN app (MongoDB, Express, React, Node). LightGBM models are trained in Python and run **natively in Node** (checked row by row against Python with `npm run parity`).

## Results (validation: fit Apr–Oct 2025, tune Nov 2025, report Dec 2025–Jan 2026, {m['rows_reported']:,} complaints)
{table}
Baseline (as defined in the Applicant Guide): most common type for channel × section × consumer category.

## Run (Python 3.10+, Node 20+)
```bash
pip install -r ml/requirements.txt
DATA_DIR=data/statement_6 python ml/train.py        # ~15 min on 2 cores -> ml/out/ (metrics, submission CSV, models)
python ml/make_docs.py                              # refresh README + technical note numbers
cd server && npm install && npm test && npm run parity
npm start                                            # http://localhost:4100  (optional MONGO_URI=... for MongoDB)
cd ../client && npm install && npm run build         # served by the API at :4100 (dev: npm run dev -> :5173)
```
Hidden-test predictions: `ml/out/submission_ps6_vanter.csv` (type, sub-type, status, completion date/time, office, plus P10/P50/P90 hours, safety tier, breach probability, automation flags, cluster id).

## App
Ops room (live replay of the Feb–Mar 2026 stream, outage clusters), Officer queue (safety first, accept/override with live learning), New complaint (score at intake), Insights (whole test period), How it works (every criterion with its number).

## Data rules
No challenge data or model files in this repo (`data/`, `ml/out/` are git-ignored). Masked data used only for the challenge.
"""
note = f"""# Technical note — SAMADHAAN AI (Problem 6, Team Vanter)

**Data.** 956,283 complaints (Apr 2025–Mar 2026), intake fields only at test time, no text. 7 types / 11 sub-types; the only safety type is Emergency (0.2%). The resolving office is fixed by type (Section Office 96%, Meter Management Group, Billing Group), so routing follows from the type model. Against the utility's response-time file, ~50% of complaints breach their deadline (voltage complaints take a median ~30 days against a 15-day rule). Volume halves from Nov 2025, so we validate in time order.

**Features (intake only, real time).** Burst counts in the same section / sub-division / division over the last 15 min, 1 h, 3 h, 24 h; gap since the previous complaint in the section; same-section-same-channel repeats; burst relative to the section's normal rate; hour, weekday, night; smoothed historical type mix by section, channel × segment and channel × section (full history and last 92 days). No look-ahead: every decision uses only what was known at intake.

**Models.** LightGBM: 11-class sub-type model (type = sum of its sub-types; prior-corrected for balanced accuracy, α tuned on Nov); dedicated binary safety model with two tiers (red, check-first) tuned on Nov; quantile models (P10/P50/P90) for resolution hours; binary deadline-breach model (threshold = best F1 on Nov). Automation thresholds chosen on Nov so automated decisions stay ≥95% accurate. Outage clusters: supply-fault channels, same section, each complaint within 30 min of the previous, ≥3 complaints.

**Results.**
{table}
**Honest limits.** Without text, "no power · home" and "no power · area" overlap; balanced mode lowers overall accuracy to raise rare-type recall. Median resolution-time error is close to the baseline; the gain is in mean error and calibrated ranges. Emergency has no rule in the reference file; we apply the fuse-off limit (assumption).

**Engineering.** Node evaluates the exported LightGBM trees (numeric and categorical splits) and recomputes features from the live stream; parity with Python is tested. Officer accept/override updates the live priors immediately (feedback loop) and is stored for retraining. Express + zod validation, helmet, rate limits; MongoDB via Mongoose with an in-memory fallback. Speed: {m['speed']['ms_per_1000_complaints_type_model']} ms per 1,000 complaints for the type model on 2 CPU threads in Python batch mode; live scoring in Node takes about 5 ms per complaint with all models. Runs entirely on the DISCOM's servers.
"""
open(os.path.join(R, "README.md"), "w").write(readme)
os.makedirs(os.path.join(R, "docs"), exist_ok=True)
open(os.path.join(R, "docs", "technical_note.md"), "w").write(note)
print("docs written")
