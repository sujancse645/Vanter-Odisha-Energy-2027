# NIDAAN: find the true loss, then look where nobody has
Problem 3, AT&C Loss Reduction · Team Vanter · Odisha Energy Innovation Hackathon 2027

MERN app (MongoDB, Express, React, Node) with LightGBM models trained in Python. The app shows made-up data. This folder contains no challenge records; only the summary scores in the technical note and video script come from them.

## 1. Run the app (Windows)
1. Install Node.js LTS from https://nodejs.org.
2. Open this folder.
3. Double-click `1-START-APP.bat`. The first run needs internet.
4. The browser opens http://localhost:4200. If the page is not ready, wait a few seconds and refresh.

Mac or Linux: `sh start.sh`, then open http://localhost:4200.

The app is already trained on the synthetic data, so no training is needed to see it.

## 2. Train on the synthetic data yourself (optional)
Install Python 3.11, then double-click `2-TRAIN-ON-SYNTHETIC.bat`.

## 3. Train on the real data (needed for submission)
- **Colab:** open `NIDAAN_Colab.ipynb` at colab.research.google.com. Run each cell, giving it a zip of this folder first and the dataset zip second. Unzip the downloaded `results.zip` into `ml/out/` and restart the app.
- **Laptop:** put the dataset at `data/statement_3`, then double-click `3-TRAIN-ON-REAL-DATA.bat`.

The yellow bar disappears by itself when real results are in `ml/out/`.

## What is inside
| Folder or file | What it is |
|---|---|
| `server/demo-data/` | Made-up results, so the app opens without training |
| `ml/` | Training code; `synth.py` creates the made-up data |
| `server/`, `client/` | Backend and React interface (already built) |
| `docs/video_script.md` | Speech used in the video |
| `docs/training_details.md` | How the models are trained, with synthetic scores |
| `results/validation_scores.json` | Real validation scores (summary only) |
| `docs/technical_note.md` | Technical note with the real challenge results |

## Files to submit (created in `ml/out/` by real training)
`submission_inspections.csv`, `submission_feeders.csv`. Scores for the deck are in `metrics.json`.

## Optional
- MongoDB: set `MONGO_URI` before starting. Without it, cases are lost on restart.
- Tests: `cd server && npm test`
- Change the interface: `cd client && npm install && npm run build`

## Before real use
There is no login: add the utility's sign-on first. Keep the GitHub repo private and never commit `data/` or `ml/out/` (both are in `.gitignore`).
