# Technical note — SAMADHAAN AI (Problem 6, Team Vanter)

**Data.** 956,283 complaints (Apr 2025–Mar 2026), intake fields only at test time, no text. 7 types / 11 sub-types; the only safety type is Emergency (0.2%). The resolving office is fixed by type (Section Office 96%, Meter Management Group, Billing Group), so routing follows from the type model. Against the utility's response-time file, ~50% of complaints breach their deadline (voltage complaints take a median ~30 days against a 15-day rule). Volume halves from Nov 2025, so we validate in time order.

**Features (intake only, real time).** Burst counts in the same section / sub-division / division over the last 15 min, 1 h, 3 h, 24 h; gap since the previous complaint in the section; same-section-same-channel repeats; burst relative to the section's normal rate; hour, weekday, night; smoothed historical type mix by section, channel × segment and channel × section (full history and last 92 days). No look-ahead: every decision uses only what was known at intake.

**Models.** LightGBM: 11-class sub-type model (type = sum of its sub-types; prior-corrected for balanced accuracy, α tuned on Nov); dedicated binary safety model with two tiers (red, check-first) tuned on Nov; quantile models (P10/P50/P90) for resolution hours; binary deadline-breach model (threshold = best F1 on Nov). Automation thresholds chosen on Nov so automated decisions stay ≥95% accurate. Outage clusters: supply-fault channels, same section, each complaint within 30 min of the previous, ≥3 complaints.

**Results.**
| Guide criterion | Measure | Baseline | SAMADHAAN AI |
|---|---|---|---|
| Category classification | Average accuracy across the 7 types (macro recall) | 37.9% | **54.5%** |
| | Overall accuracy, most-likely-type mode | 64.3% | **69.9%** |
| Safety-critical recall | Emergency calls caught (check-first tier) | 8.4% | **84.9%** at 19.1% flagged; red tier 56.0% at 3.8% |
| Routing accuracy | Office that resolved it | 98.5% | **98.6%** |
| Safe automation | Routing with no person at ≥95% accuracy | — | **100.0%** at 98.6% (threshold 0.3483); full classification 23.6% at 95.4% (threshold 0.8166) |
| Resolution time | Mean / median absolute error (hours) | 105.2 / 21.05 | **97.63 / 23.38**; P10–P90 covers 86.5% |
| Deadline-breach flagging | Breaches flagged at intake | — | **89.3%** (precision 58.8%, false flags 61.8% of on-time, AUC 0.716) |
| Duplicate & outage clusters | Members closing within 1 h of each other | 15.1% (random groups) | **65.3%**; 19,599 tickets merged; area-outage share 37.4% vs 20.9% |

**Honest limits.** Without text, "no power · home" and "no power · area" overlap; balanced mode lowers overall accuracy to raise rare-type recall. Median resolution-time error is close to the baseline; the gain is in mean error and calibrated ranges. Emergency has no rule in the reference file; we apply the fuse-off limit (assumption).

**Engineering.** Node evaluates the exported LightGBM trees (numeric and categorical splits) and recomputes features from the live stream; parity with Python is tested. Officer accept/override updates the live priors immediately (feedback loop) and is stored for retraining. Express + zod validation, helmet, rate limits; MongoDB via Mongoose with an in-memory fallback. Speed: 82.7 ms per 1,000 complaints for the type model on 2 CPU threads in Python batch mode; live scoring in Node takes about 5 ms per complaint with all models. Runs entirely on the DISCOM's servers.
