# SuryaSatya AI

Team Vanter · Odisha Energy Innovation Hackathon 2027 · Problem 05

A local FastAPI application with trained CatBoost models for rooftop solar.
Households can size a system, compare savings and instalments, save a reference
plan, check a quote and revisit performance after installation. Grid reviewers
can apply a transformer screen and explore additional daylight outages. The
separate bill model reconstructs monthly generation from metering features.

## Quick start on Windows

1. Extract the project ZIP to a normal folder. Keep the organisers' dataset ZIP outside that folder.
2. Use 64-bit CPython 3.12 with the Windows Python launcher, or install uv. The prepared workspace already has a Python environment.
3. Double-click **Start SuryaSatya.cmd**. It uses the local trained models if available. On first setup it looks for `statement_5_datasets.zip` in Downloads. Drag the dataset ZIP onto the launcher to train from another location or to retrain.
4. Keep the terminal open. Visit [the local planner](http://127.0.0.1:8765) if it does not open automatically. Press Ctrl+C to stop it.

Internet access is needed for the initial package installation. Training and the application run locally on CPU. A GPU is unnecessary. A modern browser and 4 GB of free RAM are recommended. Use the versions in `requirements.txt`. Tested with 64-bit CPython 3.12 on Windows.

## Reproduce from a clean checkout

From the project root in PowerShell, set the path to the external archive.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:SURYA_DATA = "$HOME\Downloads\statement_5_datasets.zip"
.\.venv\Scripts\python.exe reproduce.py
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe run.py --open
```

On macOS or Linux, use a 64-bit Python 3.12 environment.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
export SURYA_DATA="$HOME/Downloads/statement_5_datasets.zip"
.venv/bin/python reproduce.py
.venv/bin/python -m pytest -q
.venv/bin/python run.py --open
```

Alternatively, pass `--data PATH` to `reproduce.py`. It accepts the ZIP or an external folder containing `train`, `val` and `test`, each with `rooftop_solar_monthly.parquet`. The ZIP is read in memory. Never put a dataset, sample, model or prediction file in the repository.

The default output directory is `~/.surya-satya/ps05-v2`. Set `SURYA_HOME` to another private directory outside the project to override it. Use the same setting for training and serving. Training replaces the three model files, aggregate atlas, private matching index with validation summaries, metrics and prediction CSV there. Restart the web server after retraining.

## Run on new hidden inputs

After training, the following command accepts a standalone test Parquet file, challenge folder or ZIP. On Windows substitute `.venv\Scripts\python.exe` for `python` if the environment is not active.

```sh
python reproduce.py --predict-only --data "/external/test/rooftop_solar_monthly.parquet" --out "/external/predictions.csv"
```

The output preserves input order, including repeated dates, with a one-based `row_number`. The generation prediction is `tot_sol_gen_units_kwh`. Other columns are `generation_p10_kwh`, `generation_p90_kwh`, `gross_cons_units` and `meter_balance_kwh`. Predictions contain no consumer IDs. The target here is generation in kWh. kVAh is excluded. Test labels are withheld. No hidden-test accuracy is claimed.

## New decision tools

The version 2 launcher uses its own external model directory. The first run builds the new matching index and replay summaries. Existing JSON plans can still be opened in SatyaCheck. A saved bill check uses the saved monthly ranges. A new vendor comparison runs the current model at the quoted size.

### Solar Twin

Open **Solar planner → Solar Twin**. The local matching index includes 378 eligible training homes. Each has at least three earlier monthly import totals with zero exports, ending at least 30 days before the earliest available meter date. Each has at least two monthly totals with consistent generation and export at least 30 days after the latest available meter date. Month totals combine eligible postings. Like the buyer model, the index requires domestic service, usable recorded capacity and a supported month for post-solar production.

Match median pre-solar monthly imports within 25% of entered use and median installed capacity within 0.5 kW of the proposed size. Require at least 10 distinct homes. If the chosen circle has fewer, pool all circles using the same demand and size criteria. Otherwise suppress the comparison when the threshold cannot be met. Each matched home carries equal weight. The ranges show the 10th to 90th percentiles of per-home monthly averages. The self-use comparison requires at least 10 producing households. Import changes may reflect seasonal demand or changes in usage.

### Solar Regret Minimizer

Open **Solar planner → Size economics**. Compare 1–5 kW in 0.5 kW increments over a user-selected 1–30 years. The initial comparison uses 15 years and the middle savings case. Switch to low or high and choose the best feasible size in the planner. Net benefit equals years × annual benefit minus installed cost after support. The no-purchase option has zero net benefit and wins if no size creates positive value. Ties favour the smaller size. Site checks include roof, sanctioned load and transformer capacity when supplied.

The comparison reports the extra half-kW's capital cost, savings, monthly EMI and simple payback. The ranking excludes borrowing costs, discounting, maintenance and degradation. It assumes constant annual benefits. The separate automatic size recommendation still aims to match energy use.

### Vendor Promise Decoder

Open **SatyaCheck → Vendor quote**. The application solves the entered annual saving for on-site use. With generation G, annual benefit B, retail rate R and export credit C, required self-use in kWh equals (B − G × C) / (R − C). Direct use cannot exceed either output or demand. The system handles equal rates, reversed rates, impossible savings and zero output. The peer range reflects the months observed, which may differ from an annual claim. Use it to ask follow-up questions.

### Solar Confidence Score

Open **Solar planner → Confidence**. This is an uncalibrated planning checklist. It weights comparable homes (25), forecast spread (25), seasonal support (20), low-case EMI coverage (20) and site/grid information (10). Each factor has an explanation. A site conflict is shown separately and cannot be cancelled out by a high score.

### Before & after simulator

**Historical replay** predicts monthly generation using only circle, capacity and month. The pre-solar import median estimates demand for the self-use calculation. The held-out subset with sufficient paired history contains 87 households and 271 monthly observations. The mean absolute error is 32.54 kWh and 234 of 271 fall inside P10–P90. Generation evaluation includes all eligible observations. Flow-based comparisons retain the 265 consistent observations from 86 homes. Reported bill amounts are energy-only scenarios at the rates in the planner. A higher post-installation bill can coexist with positive solar benefit when demand increases.

In **My bills**, supply 3–12 pre-solar monthly readings and optionally up to 12 distinct post-solar months of measured generation, imports and exports. Use complete, aligned periods. The tool compares forecast and actual generation, estimates the generation benefit and can transfer median demand to the main planner. The example is synthetic. Raw input rows remain in browser memory. Only the median, system size and other plan settings are used for server inference.

## Using the app

- **Solar planner** starts with an illustrative household. Change monthly pre-solar demand, roof, load, import price and export credit. Compare sizes, then edit installation cost, fixed support, financing and additional outages. Save the dated JSON reference for future checks or print a certificate locally.
- **SatyaCheck** compares a vendor's claimed annual output and savings with estimates at the quoted size. Open a saved plan for a monthly bill comparison. Use readings from the same full billing period. Saved JSON is editable and is not authenticated.
- **Grid review** checks available roof and load, optional transformer capacity and additional outage hours. The limit is rating × power factor × entered percentage, less already connected PV. This is a configurable screen. Confirm actual rules and feasibility separately.
- **Model results** shows aggregate validation by location and size. Try a single illustrative bill. The batch script uses the supplied fields directly.

The local API exposes `GET /api/model`, `POST /api/plan`, `POST /api/estimate`, `POST /api/quote`, `POST /api/economics` and schemas at `/openapi.json`. The defaults in the first response are a valid plan request. Interactive estimates are stateless.

## Method and limits

- The script verifies consumer separation before training. A seeded split of training IDs reserves one fifth for interval calibration. Validation and test labels are excluded from training. The feature allowlist excludes gross consumption, both generation targets and identifiers. No future bills are needed.
- The bill model learns generation minus export with CatBoost P10/P50/P90 regression. It adds export back, corrects interval width on exporting calibration bills, enforces ordered non-negative bands and rounds to four decimals. Coverage includes both endpoints. Zero-heavy pre-installation rows can inflate coverage. The exporting subset is reported separately.
- The utility gross field often differs from physical consumption. A separate median model estimates its residual from non-negative net imports. The app also shows physical meter balance as max(0, import − export + estimated generation). The gross model never feeds the generation estimate.
- The buyer model uses only circle, month and capacity for inference. Domestic records require capacity 0.5–10 in the source field and posting at least 30 days after generation-meter installation, with net-meter fallback. Eligible bills are summed per consumer-month. Recorded capacity is treated as kW, an assumption. The model interpolates yield between 1 and 3 kW and holds it constant per kW outside those anchors. Sparse local months average supported circles. Groups below ten consumers are suppressed.
- Only June to September have sufficient eligible observations. Other months repeat the average of these modelled months. Annual ranges sum monthly quantiles as scenarios. Annual coverage has not been measured. No irradiance, shading, feeder or transformer data is inferred.
- Automatic sizing chooses the closest annual generation match in 0.5 kW steps between 1 and 5 kW subject to roof and sanctioned load. The self-use curve interpolates median direct-use shares by generation-to-demand ratio, subject to energy bounds. Extra daylight outage hours reduce output by hours / 360. Do not add historical outages again.
- Annual benefit combines self-use at the entered retail price with export at its entered credit. Simple payback divides net cost by mid-case benefit. EMI uses a fixed monthly rate on a reducing balance. The low-case comparison uses annual low savings divided by 12. Fixed charges, slabs, maintenance, degradation and tariff changes are excluded. These are user scenarios. The dataset contains no verified financial terms.

## Validation

Run `reproduce.py` for the exact metrics and subgroup counts in `metrics.json`. The generation baseline multiplies capacity by the training circle-month median kWh per positive kW, falling back to the monthly then overall median. Non-positive or missing capacities use the positive training median. The household comparison uses eligible consumer-months. The gross baseline adds imports minus exports to baseline generation.

| Validation task | Records | Baseline MAE, kWh | Model MAE, kWh | P10–P90 coverage |
| --- | ---: | ---: | ---: | ---: |
| All bills, 166 unseen consumers | 1,800 | 24.81 | 11.58 | 91.9% |
| Bills with exports | 553 | 57.19 | 34.13 | 78.7% |
| Prospective household months | 296 | 38.04 | 32.89 | 86.5% |
| Utility gross field | 1,800 | 63.75 | 2.16 | — |
| Physical balance vs utility gross | 1,800 | 63.75 | 61.56 | — |

These are development validation results. The household improvement is about 13.5%, below the original 15% goal. The gross-field result measures billing behaviour and does not verify actual demand.

## Privacy and licences

Run on loopback only. There is no account management or public deployment configuration. The app uses local assets, disables request access logs and stores no entered bills. JSON certificates are saved only on request. Keep them and all generated outputs private. The external `evidence.json` contains derived per-household summaries without IDs from training and aggregate validation replay results. It must stay private. The browser receives only grouped statistics. Never publish it or commit it to Git. Use only trusted model files. Keep any repository private and follow the challenge retention terms. See [LICENSE](LICENSE) and [component and AI declarations](THIRD_PARTY.md).
