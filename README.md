# Team Vanter: Odisha Energy Innovation Hackathon 2027, Stage 2
Chennai Institute of Technology · Sujan L (team lead), Suganth Ravindran, Sai Kowshik Ram K

One folder per problem. Each has its own README, code, tests and technical note.

| Problem | Folder | Project | Built with |
|---|---|---|---|
| **3** AT&C Loss Reduction and Power Theft Detection | [`problem-3-nidaan`](problem-3-nidaan) | **NIDAAN** | LightGBM, Node.js, React |
| **5** Rooftop Solar Adoption Acceleration Platform | [`problem-5-surya-satya`](problem-5-surya-satya) | **SURYA-SATYA AI** | CatBoost, FastAPI, JavaScript |
| **6** Consumer Grievance Intelligence System | [`problem-6-samadhaan`](problem-6-samadhaan) | **SAMADHAAN AI** | LightGBM, Node.js, React |

## Main results
Measured on validation data the models were not trained on. Hidden-test scores are not known.

| Problem | Measure | Simple baseline | Ours |
|---|---|---:|---:|
| 3 | Billed energy per feeder, weighted error (lower is better) | 20.6% | **15.8%** |
| 3 | Rarer findings spotted, DAE and UUE | 30%, 29% | **70%, 70%** |
| 5 | Monthly solar generation, average error in kWh (lower is better) | 24.81 | **11.58** |
| 5 | Same, for a household before installing | 38.04 | **32.89** |
| 6 | Emergency complaints caught, checking 19% of complaints first | 8.4% | **84.9%** |
| 6 | Average accuracy across the 7 complaint types | 37.9% | **54.5%** |

Weak results and limits are in each technical note: [Problem 3](problem-3-nidaan/docs/technical_note.md) · [Problem 5](problem-5-surya-satya/docs/technical_note.md) · [Problem 6](problem-6-samadhaan/docs/technical_note.md)

## How to run
| Problem | Quick start | Needs the challenge data? |
|---|---|---|
| 3 | Double-click `1-START-APP.bat`, then open http://localhost:4200 | No. It opens with made-up demo data |
| 5 | Drag the dataset zip onto `Start SuryaSatya.cmd`; opens http://127.0.0.1:8765 | Yes, for the first run |
| 6 | Train with `SAMADHAAN_Colab.ipynb` or `ml/train.py`, build the client, then `npm start` in `server`; open http://localhost:4100 | Yes, for the first run |

Full steps are in each folder's README.

## Data rules
This repository holds code and summary scores only. It has no challenge records, trained models or predictions, and the `.gitignore` files block them. Keep this repository private.
