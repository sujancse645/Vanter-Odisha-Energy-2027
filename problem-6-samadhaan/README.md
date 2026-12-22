# SAMADHAAN AI — Consumer Grievance Intelligence System (Problem 6)
Team Vanter · Odisha Energy Innovation Hackathon 2027

MERN app (MongoDB, Express, React, Node). LightGBM models are trained in Python and run **natively in Node** (checked row by row against Python with `npm run parity`).

## Results (validation: fit Apr–Oct 2025, tune Nov 2025, report Dec 2025–Jan 2026, 91,685 complaints)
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
