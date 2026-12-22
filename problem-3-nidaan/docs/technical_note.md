# Technical note: NIDAAN
Problem 3, AT&C Loss Reduction and Power Theft Detection · Team Vanter, Chennai Institute of Technology
Odisha Energy Innovation Hackathon 2027, Stage 2

## Summary
NIDAAN estimates where energy is really lost, forecasts what an inspection would find, and plans patrols that also reach rarely visited areas. On feeders the models had never seen, error in billed energy fell from 20.6% to 15.8%, and error in amount collected fell from 27.1% to 21.4%. It does not identify thieves: the data cannot support that, and a named officer decides every case.

## Results on the challenge validation split
The simple rule is the usual value for the same section (inspections) or month (feeders).

| Measure | Better is | Simple rule | NIDAAN |
|---|---|---|---|
| Billed energy, weighted error | lower | 20.6% | **15.8%** |
| Amount billed, weighted error | lower | 24.2% | **19.4%** |
| Amount collected, weighted error | lower | 27.1% | **21.4%** |
| Loss per feeder, average error | lower | 12.3 points | **9.7 points** |
| Loss captured by our top 37 of 185 feeders | higher | 92.5% | **94.7%** |
| TrueLoss: hidden last month, against latest month's loss | lower | 12.3% | **11.2%** |
| TrueLoss: hidden last month, against cumulative loss | lower | 14.4% | **11.2%** |
| Correct finding, most likely version | higher | 79.9% | **81.2%** (81.3%) |
| DAE findings spotted, balanced version | higher | 30% | **70%** |
| UUE findings spotted, balanced version | higher | 29% | **70%** |
| Direct tapping spotted, balanced version | higher | **95%** | 70% |
| Average error in assessment | lower | ₹11,310 | **₹10,867** (₹10,974) |
| Typical (median) error in assessment | lower | ₹5,900 | **₹5,597** (₹5,750) |
| Amounts inside the 80% range | near 80% | – | 83.8% (80.4%) |

Checked on 1,521 feeder-months and 10,313 inspections. TrueLoss was checked on 717 feeders. Figures in brackets are for planning mode, which uses only earlier visits. With 30% of feeder months removed, billed-energy error was 18.7%. Hidden-test scores are not known yet.

**How to read this.** The clear gains are in feeder energy and in spotting the two less common findings. Finding type and assessment amount improve only slightly. Always answering "direct tapping" would be right 76.6% of the time. The balanced version finds rare types by giving up accuracy on direct tapping.

## What the data allows
Only 20 of 68,145 inspections found nothing wrong, so the data can teach *which kind* and *how large*, not *whether* theft occurred. Inspections are not linked to feeders. The hidden test gives only date and place for inspections, and only input energy for feeders.

## Method
**Feeder ledger.** LightGBM predicts billed kWh, billed rupees and collected rupees per unit of input energy. Training is weighted so that its loss equals absolute error in kWh or rupees. Inputs are the input level, its seasonality and variability, neighbouring months, and a ridge model on words in the feeder name, computed out of fold. AT&C loss = 1 − billing efficiency × collection efficiency (capped at 100%).

**TrueLoss.** billed(t) = efficiency × ((1 − lag) × input(t) + lag × input(t−1)). The lag is fitted for each feeder and the median efficiency is kept, so one catch-up bill does not move it. It needs four consecutive month pairs; otherwise cumulative loss is used. No feeder in this data billed more than it was supplied, so here the delay appears as month-to-month swings.

**FindingCast.** LightGBM learns from time-weighted outcomes of *other* consumers' inspections in the same section, sub-division and division. *Scoring* mode may use nearby dates on both sides, as the held-out split allows. *Planning* mode uses only earlier dates and is the fair guide to field use. Amount ranges are calibrated on half of the validation consumers and measured on the other half.

**Patrol planner.** Each section has an average assessment, pulled towards its sub-division's average when visits are few, and an uncertainty. Visits go to the highest expected value with diminishing returns. A set share (10% at first) goes to rarely visited sections whose upper estimate is high. The share changes only after 30 served cases of each kind.

**Case clock.** Units = load × hours × load factor (OERC Supply Code 2019, Reg. 161), with the period capped at 12 months, twice the tariff, and 30 days to a final order. A named officer approves every step.

## Training and checks
Settings were chosen by grouped cross-validation on the training split only, so no consumer or feeder appears on both sides of a check. The final models were refitted on training and validation data, then predicted 10,140 hidden inspections and 1,514 hidden feeder-months. Full training took about 11 minutes on free Google Colab. All 10 backend tests pass.

**System.** Python, Node.js, Express and React, with optional MongoDB, on one server. No new meters are needed.

## Responsible use and limits
- Masked data only, with no attempt to identify anyone and no automatic penalty. Challenge data stays out of the code repository.
- Technical loss is an adjustable allowance, not a measurement: no line or transformer data was provided.
- Assessed amounts are not cash collected. Expected patrol value assumes areas keep paying at past rates, and is untested.
- Patrols are ranked from inspection history, not feeder loss, because the tables are not linked.
- The app has no login yet. The utility's sign-on must be added before live use.
