from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "core_reference"
PROCESSED = ROOT / "data" / "processed" / "core_reference"
REPORTS = ROOT / "reports"

FILES = [
    "terrain",
    "weather",
    "historical_transitions",
]


def clean_file(name):
    source = RAW / f"{name}.csv"
    destination = PROCESSED / f"{name}.csv"

    df = pd.read_csv(source)

    original_rows = len(df)

    # Remove exact duplicate rows only.
    df = df.drop_duplicates().copy()

    cleaned_rows = len(df)

    # Preserve missing values and sentinel values.
    # Do not invent replacement measurements.

    PROCESSED.mkdir(parents=True, exist_ok=True)

    df.to_csv(destination, index=False)

    return {
        "file": name,
        "original_rows": int(original_rows),
        "cleaned_rows": int(cleaned_rows),
        "duplicates_removed": int(original_rows - cleaned_rows),
        "remaining_duplicates": int(df.duplicated().sum()),
        "missing_values": {
            str(column): int(count)
            for column, count in df.isna().sum().items()
            if count > 0
        },
    }


def main():
    print("\nREFERENCE DATA CLEANING")
    print("=" * 50)

    report = {}

    for name in FILES:
        result = clean_file(name)
        report[name] = result

        print(f"\n{name.upper()}")
        print("Original rows:", result["original_rows"])
        print("Cleaned rows:", result["cleaned_rows"])
        print("Duplicates removed:", result["duplicates_removed"])
        print("Remaining duplicates:", result["remaining_duplicates"])
        print("Missing values:", result["missing_values"])

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "reference_cleaning_report.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print(f"\nReport saved: {output}")
    print("\nREFERENCE DATA CLEANING COMPLETED")


if __name__ == "__main__":
    main()