"""Train, calibrate, validate and predict. Independent of any running web server."""
import argparse
import json
import os
from pathlib import Path

from surya.data import SPLITS, check_split, external, read_split, store_dir
from surya.evaluation import evaluate, predict_table
from surya.evidence import build_evidence
from surya.models import SolarModel


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", default=os.environ.get("SURYA_DATA"),
                        help="External challenge ZIP or statement_5 folder. Defaults to SURYA_DATA.")
    parser.add_argument("--predict-only", action="store_true", help="Load trained models and read just the test split. Also accepts a standalone Parquet file.")
    parser.add_argument("--out", type=Path, help="External path for ordered predictions (.csv)")
    args = parser.parse_args()
    if not args.data:
        parser.error("Provide --data or set SURYA_DATA to the external archive or dataset folder.")
    home = store_dir()
    out = external(args.out or home / "predictions.csv")
    if out.suffix.lower() != ".csv":
        parser.error("--out must end in .csv")
    if not args.predict_only:
        frames = {s: read_split(args.data, s) for s in SPLITS}
        check_split(frames)
        print("Fitting household yield, bill generation and utility gross models...", flush=True)
        model = SolarModel.train(frames["train"])
        scores = evaluate(model, frames["train"], frames["val"])
        evidence = build_evidence(model, frames["train"], frames["val"])
        if evidence["replay"]:
            replay = evidence["replay"][0]
            print(f"Before/after replay: {replay['homes']} homes, {replay['rows']} months, "
                  f"generation MAE {replay['mae']:.2f} kWh")
        model.save(home)
        (home / "evidence.json").write_text(json.dumps(evidence, allow_nan=False), encoding="utf-8")
        (home / "metrics.json").write_text(json.dumps(scores, indent=2, allow_nan=False), encoding="utf-8")
        print("Held-out validation | MAE in kWh")
        for name in ("bill", "exporting", "buyer", "gross", "balance"):
            if name in scores:
                row = scores[name]
                cov = f" | coverage {row['coverage']:.1f}%" if "coverage" in row else ""
                print(f"{name:10s} {row['mae']:7.2f} | baseline {row['baseline']:7.2f}{cov}")
        print(f"Model and validation summary: {home}")
        test = frames["test"]
    else:
        test = read_split(args.data, "test")
    preds = predict_table(SolarModel.load(home), test)
    out.parent.mkdir(exist_ok=True, parents=True)
    preds.to_csv(out, index=False)
    print(f"{len(preds)} ordered predictions: {out}")


if __name__ == "__main__":
    main()
