
from pathlib import Path
import json
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data" / "processed" / "checkpoints"
REPORT_DIR = ROOT / "reports"


def main():

    print("\nTHE BLACKOUT CHECKPOINT CLEANER")
    print("=" * 45)

    results = []

    files = sorted(DATA_DIR.rglob("*.csv"))

    if not files:
        raise FileNotFoundError(
            "No checkpoint CSV files found. Run checkpoint_engine.py first."
        )

    for path in files:

        df = pd.read_csv(path)

        before = len(df)

        cleaned = df.drop_duplicates().copy()

        removed = before - len(cleaned)

        cleaned.to_csv(path, index=False)

        results.append({
            "file": str(path.relative_to(ROOT)),
            "rows_before": before,
            "rows_after": len(cleaned),
            "exact_duplicates_removed": removed,
        })

        print(
            f"{path.name}: "
            f"{before:,} -> {len(cleaned):,}, "
            f"removed {removed:,}"
        )

    report = {
        "project": "THE BLACKOUT",
        "operation": "Exact duplicate removal",
        "files_processed": len(results),
        "total_rows_before": sum(
            item["rows_before"] for item in results
        ),
        "total_rows_after": sum(
            item["rows_after"] for item in results
        ),
        "total_duplicates_removed": sum(
            item["exact_duplicates_removed"] for item in results
        ),
        "files": results,
    }

    REPORT_DIR.mkdir(parents=True, exist_ok=True)

    output = REPORT_DIR / "checkpoint_cleaning_report.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\n" + "=" * 45)
    print(f"Files processed: {len(results)}")
    print(
        "Exact duplicates removed:",
        report["total_duplicates_removed"],
    )
    print(f"Report saved: {output}")
    print("\nCHECKPOINT CLEANING COMPLETED")


if __name__ == "__main__":
    main()
