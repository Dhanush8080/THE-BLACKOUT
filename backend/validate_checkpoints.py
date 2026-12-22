
from pathlib import Path
import json

import pandas as pd


ROOT = Path(__file__).resolve().parents[1]

DATA_DIR = ROOT / "data" / "processed" / "checkpoints"
REPORT_DIR = ROOT / "reports"

SCENARIOS = ["CAL01", "BLIND01", "BLIND02"]
STEPS = [18, 30, 42, 54, 66]

REQUIRED_COLUMNS = {
    "thermal": [
        "scenario_id",
        "packet_id",
        "cell_id",
        "event_step",
        "available_step",
    ],
    "weather": [
        "scenario_id",
        "packet_id",
        "event_step",
        "available_step",
    ],
}


def validate_file(path, scenario, step, data_type):

    result = {
        "file": str(path.relative_to(ROOT)),
        "scenario": scenario,
        "cutoff_step": step,
        "type": data_type,
        "passed": True,
        "errors": [],
        "records": 0,
        "duplicate_packet_ids": 0,
    }

    if not path.exists():
        result["passed"] = False
        result["errors"].append("File does not exist.")
        return result

    df = pd.read_csv(path)

    result["records"] = len(df)

    missing = [
        column
        for column in REQUIRED_COLUMNS[data_type]
        if column not in df.columns
    ]

    if missing:
        result["passed"] = False
        result["errors"].append(
            f"Missing columns: {missing}"
        )
        return result

    if not (df["scenario_id"] == scenario).all():
        result["passed"] = False
        result["errors"].append(
            "Scenario mismatch detected."
        )

    if (df["available_step"] > step).any():
        result["passed"] = False
        result["errors"].append(
            "Packet arrived after checkpoint."
        )

    if (df["event_step"] > step).any():
        result["passed"] = False
        result["errors"].append(
            "Future measurement detected."
        )

    duplicates = int(
        df["packet_id"].duplicated().sum()
    )

    result["duplicate_packet_ids"] = duplicates

    if duplicates > 0:
        result["errors"].append(
            "Duplicate packet IDs found. Review required."
        )

    return result


def main():

    print("\nTHE BLACKOUT CHECKPOINT VALIDATOR")
    print("=" * 45)

    results = []

    for scenario in SCENARIOS:

        print(f"\nChecking {scenario}")

        for step in STEPS:

            for data_type in ["thermal", "weather"]:

                filename = (
                    f"{scenario}_step_{step:03d}_{data_type}.csv"
                )

                path = DATA_DIR / scenario / filename

                result = validate_file(
                    path,
                    scenario,
                    step,
                    data_type,
                )

                results.append(result)

                status = (
                    "PASS" if result["passed"] else "FAIL"
                )

                print(
                    f"  {filename}: {status} "
                    f"({result['records']:,} records)"
                )

                for error in result["errors"]:
                    print(f"    ISSUE: {error}")

    passed = sum(
        1 for item in results if item["passed"]
    )

    failed = len(results) - passed

    report = {
        "project": "THE BLACKOUT",
        "validation": "Checkpoint Integrity",
        "files_checked": len(results),
        "passed": passed,
        "failed": failed,
        "results": results,
    }

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    output = REPORT_DIR / "checkpoint_validation.json"

    with open(
        output,
        "w",
        encoding="utf-8",
    ) as file:
        json.dump(report, file, indent=4)

    print("\n" + "=" * 45)
    print(f"Files checked: {len(results)}")
    print(f"Passed: {passed}")
    print(f"Failed: {failed}")
    print(f"Report saved: {output}")

    if failed:
        print("\nVALIDATION NEEDS REVIEW")
    else:
        print("\nCHECKPOINT VALIDATION COMPLETED")


if __name__ == "__main__":
    main()
