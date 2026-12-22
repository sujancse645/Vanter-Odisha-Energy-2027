# How the models are trained
**For the real challenge results, see `technical_note.md`.** The numbers below come from synthetic data made by `ml/synth.py` and only show that the code works.

| | Feeder models | Inspection models |
|---|---|---|
| Algorithm | LightGBM, three models averaged | LightGBM |
| Predicts | Energy billed, amount billed, amount collected | Type of finding, assessment amount, 80% range |
| Main inputs | Input energy, season, neighbouring months, words in the feeder name | Time-weighted results of other consumers in the same section, sub-division and division |
| Split | By feeder | By consumer |
| Settings chosen by | 4-fold grouped cross-validation on train | 3-fold grouped cross-validation on train |
| Checked on | `val`, not used to choose settings | `val`, not used to choose settings |

After checking, the models are refitted on train + val and predict the hidden test.

## Data size (synthetic)
| Table | Train | Val | Test |
|---|---|---|---|
| Inspections | 47,672 | 10,350 | 10,123 |
| Feeder months | 6,876 | 1,301 | 1,416 |

## Results on synthetic val
| Measure | Simple rule | NIDAAN |
|---|---|---|
| Energy billed, error | 15.6% | 7.5% |
| Amount billed, error | 44.7% | 7.5% |
| Amount collected, error | 48.7% | 11.2% |
| Loss captured by the top 36 of 182 feeders | 80.4% | 93.7% |
| Next-month billed energy, error (TrueLoss, against cumulative loss) | 6.5% | 3.1% |
| Correct finding type | 58.6% | 58.7% |
| Average across finding types (balanced version) | 33.7% | 58.5% |
| Average error in assessment | ₹11,024 | ₹10,966 |

Weak spots: plain finding-type accuracy and assessment amount barely beat the simple rule. The gain is in recognising the rarer types; the balanced version gives up some plain accuracy for it (53.3%).
The synthetic bills were generated with the same billing-delay pattern that TrueLoss assumes, so its result here is flattering.
Training took about two and a half minutes on two processor cores.
