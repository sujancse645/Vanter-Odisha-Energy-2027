# Technical note: SURYA-SATYA AI
Problem 5, Rooftop Solar Adoption Acceleration Platform · Team Vanter, Chennai Institute of Technology

## Summary
SURYA-SATYA AI helps a household size a rooftop solar system, compare savings and instalments, test a vendor's promise and check performance after installation. CatBoost models give a low, middle and high estimate (P10, P50, P90). Everything runs on the user's own computer.

## Results on consumers the models had not seen
| Validation task | Records | Baseline error (MAE, kWh) | Model error (MAE, kWh) | Inside P10-P90 |
|---|---:|---:|---:|---:|
| All bills, 166 consumers | 1,800 | 24.81 | **11.58** | 91.9% |
| Bills with exports | 553 | 57.19 | **34.13** | 78.7% |
| Prospective household months | 296 | 38.04 | **32.89** | 86.5% |
| Utility gross field | 1,800 | 63.75 | **2.16** | - |
| Physical balance against utility gross | 1,800 | 63.75 | 61.56 | - |

In the before-and-after replay (87 homes, 271 months), generation error was 32.54 kWh and 234 of 271 months fell inside the range. Hidden-test scores are not known.

## Method
- **Bill model.** Learns generation minus export, then adds export back. Ranges are calibrated on consumers kept apart from training.
- **Household model.** Uses only electricity circle, month and system size, so it works before anything is installed.
- **Utility gross model.** Kept separate and never used in the generation estimate.
- **Baseline.** Capacity times the median monthly yield for that circle, from training data.
- **Decision tools.** Solar Twin, Solar Regret Minimizer, Vendor Promise Decoder, Solar Confidence Score and a grid review.

## Limits
- The household model improved error by 13.5%, below our 15% goal.
- Only June to September have enough records; other months use the average of those.
- The data has no roof, shading or transformer details and no verified costs, so money figures are user scenarios.
- The confidence score is a checklist, not a probability.
- The utility gross result reflects billing practice, not measured demand.

The README has the full method and steps to reproduce these results.
