from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
REPORTS = ROOT / "reports"

FILE = RAW / "calibration_truth.csv"

def main():
    print("\nCALIBRATION DATA INSPECTION")
    print("=" * 50)

    df = pd.read_csv(FILE)

    report = {
        "rows": int(len(df)),
        "columns": list(df.columns),
        "missing_values": {
            str(k): int(v)
            for k, v in df.isna().sum().items()
            if v > 0
        },
        "exact_duplicates": int(df.duplicated().sum()),
        "scenarios": sorted(df["scenario_id"].unique().tolist()),
        "checkpoint_steps": sorted(
            df["cutoff_step"].unique().tolist()
        ),
        "label_distributions": {},
    }

    label_columns = [
        "burning_now",
        "affected_now",
        "new_affected_3",
        "new_affected_6",
        "burnable",
    ]

    for column in label_columns:
        report["label_distributions"][column] = {
            str(k): int(v)
            for k, v in df[column].value_counts(
                dropna=False
            ).items()
        }

    print("Rows:", report["rows"])
    print("Columns:", report["columns"])
    print("Missing values:", report["missing_values"])
    print("Exact duplicates:", report["exact_duplicates"])
    print("Scenarios:", report["scenarios"])
    print("Checkpoint steps:", report["checkpoint_steps"])

    print("\nLABEL DISTRIBUTIONS")

    for column, distribution in report["label_distributions"].items():
        print(f"\n{column}")
        for label, count in distribution.items():
            print(f"  {label}: {count}")

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "calibration_inspection_report.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\nReport saved:", output)
    print("\nCALIBRATION INSPECTION COMPLETED")


if __name__ == "__main__":
    main()