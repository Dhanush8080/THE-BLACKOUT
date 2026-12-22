from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
REPORTS = ROOT / "reports"

FILES = {
    "scenario_catalog": RAW / "scenario_catalog.csv",
    "checkpoints": RAW / "checkpoints.csv",
    "resources": RAW / "core_reference" / "resources.csv",
    "sensor_sources": RAW / "sensor_sources.csv",
}


def inspect_file(name, path):
    df = pd.read_csv(path)

    result = {
        "rows": int(len(df)),
        "columns": list(df.columns),
        "missing_values": {
            str(k): int(v)
            for k, v in df.isna().sum().items()
            if v > 0
        },
        "records": df.to_dict(orient="records"),
    }

    print(f"\n{name.upper()}")
    print("Rows:", result["rows"])
    print("Columns:", result["columns"])
    print("Missing values:", result["missing_values"])

    for record in result["records"]:
        print(record)

    return result


def main():
    print("\nSCENARIO METADATA INSPECTION")
    print("=" * 50)

    report = {}

    for name, path in FILES.items():
        report[name] = inspect_file(name, path)

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "scenario_metadata_report.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4, default=str)

    print("\nReport saved:", output)
    print("\nSCENARIO METADATA INSPECTION COMPLETED")


if __name__ == "__main__":
    main()