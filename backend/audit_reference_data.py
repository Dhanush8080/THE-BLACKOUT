
from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "core_reference"
REPORTS = ROOT / "reports"

FILES = {
    "terrain": RAW / "terrain.csv",
    "weather": RAW / "weather.csv",
    "historical_transitions": RAW / "historical_transitions.csv",
}


def audit_file(name, path):

    df = pd.read_csv(path)

    result = {
        "rows": int(len(df)),
        "columns": list(df.columns),
        "exact_duplicate_rows": int(df.duplicated().sum()),
        "missing_values": {
            str(k): int(v)
            for k, v in df.isna().sum().items()
            if v > 0
        },
        "sentinel_minus_999": {
            str(column): int((df[column] == -999).sum())
            for column in df.select_dtypes(include="number").columns
        },
    }

    if name == "terrain":
        result["unique_cells"] = int(df["cell_id"].nunique())
        result["duplicate_cell_rows"] = int(
            df.duplicated(subset=["cell_id"]).sum()
        )

        result["duplicate_cell_examples"] = (
            df.loc[
                df.duplicated(subset=["cell_id"], keep=False),
                "cell_id"
            ]
            .drop_duplicates()
            .head(10)
            .tolist()
        )

    if name == "weather":
        result["speed_units"] = {
            str(k): int(v)
            for k, v in df["speed_unit"].value_counts(
                dropna=False
            ).items()
        }

    if name == "historical_transitions":
        result["scenario_id_type"] = str(
            df["scenario_id"].dtype
        )

        result["scenario_id_values"] = (
            df["scenario_id"].drop_duplicates().head(20).tolist()
        )

    return result


def main():

    print("\nREFERENCE DATA QUALITY AUDIT")
    print("=" * 50)

    report = {}

    for name, path in FILES.items():

        result = audit_file(name, path)
        report[name] = result

        print(f"\n{name.upper()}")
        print(f"Rows: {result['rows']}")
        print(
            "Exact duplicate rows:",
            result["exact_duplicate_rows"]
        )
        print(
            "Missing values:",
            result["missing_values"]
        )
        print(
            "Sentinel counts:",
            result["sentinel_minus_999"]
        )

        if name == "terrain":
            print("Unique cells:", result["unique_cells"])
            print(
                "Duplicate cell rows:",
                result["duplicate_cell_rows"]
            )
            print(
                "Duplicate cell examples:",
                result["duplicate_cell_examples"]
            )

        if name == "weather":
            print("Speed units:", result["speed_units"])

        if name == "historical_transitions":
            print(
                "Scenario ID values:",
                result["scenario_id_values"]
            )

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "reference_data_audit.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4, default=str)

    print(f"\nReport saved: {output}")
    print("\nREFERENCE DATA AUDIT COMPLETED")


if __name__ == "__main__":
    main()
