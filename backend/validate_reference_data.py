from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "processed" / "core_reference"
REPORTS = ROOT / "reports"

FILES = {
    "terrain": DATA / "terrain.csv",
    "weather": DATA / "weather.csv",
    "historical_transitions": DATA / "historical_transitions.csv",
}

def main():
    print("\nREFERENCE DATA VALIDATION")
    print("=" * 50)

    report = {}
    failures = 0

    for name, path in FILES.items():
        df = pd.read_csv(path)

        checks = {
            "file_exists": path.exists(),
            "no_exact_duplicates": not df.duplicated().any(),
            "no_empty_dataframe": not df.empty,
            "columns_present": len(df.columns) > 0,
        }

        if name == "terrain":
            checks["4096_unique_cells"] = df["cell_id"].nunique() == 4096
            checks["no_duplicate_cell_ids"] = not df["cell_id"].duplicated().any()

        report[name] = {
            "rows": int(len(df)),
            "checks": checks,
            "missing_values": {
                str(column): int(count)
                for column, count in df.isna().sum().items()
                if count > 0
            },
        }

        print(f"\n{name.upper()}")

        for check, passed in checks.items():
            status = "PASS" if passed else "FAIL"
            print(f"[{status}] {check}")

            if not passed:
                failures += 1

        print("Rows:", len(df))
        print("Missing values:", report[name]["missing_values"])

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "reference_validation_report.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\nFailed checks:", failures)
    print("Report saved:", output)

    if failures:
        print("REFERENCE VALIDATION FAILED")
    else:
        print("REFERENCE VALIDATION PASSED")


if __name__ == "__main__":
    main()