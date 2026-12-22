
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]

DATA_DIR = ROOT / "data" / "processed" / "checkpoints"

SCENARIOS = ["CAL01", "BLIND01", "BLIND02"]
STEPS = [18, 30, 42, 54, 66]

def inspect_file(path):

    df = pd.read_csv(path)

    exact_duplicate_rows = int(
        df.duplicated().sum()
    )

    duplicate_mask = df["packet_id"].duplicated(
        keep=False
    )

    duplicate_records = df[duplicate_mask]

    duplicate_id_groups = (
        duplicate_records["packet_id"].nunique()
    )

    conflicting_ids = []

    for packet_id, group in duplicate_records.groupby(
        "packet_id",
        dropna=False,
    ):

        if len(group.drop_duplicates()) > 1:
            conflicting_ids.append(str(packet_id))

    return {
        "file": path.name,
        "total_rows": len(df),
        "exact_duplicate_rows": exact_duplicate_rows,
        "duplicate_id_groups": int(duplicate_id_groups),
        "conflicting_id_groups": len(conflicting_ids),
        "sample_conflicting_ids": conflicting_ids[:5],
    }


def main():

    print("\nPACKET DUPLICATE INSPECTION")
    print("=" * 65)

    results = []

    for scenario in SCENARIOS:

        for step in STEPS:

            for data_type in ["thermal", "weather"]:

                filename = (
                    f"{scenario}_step_{step:03d}_{data_type}.csv"
                )

                path = DATA_DIR / scenario / filename

                if path.exists():
                    result = inspect_file(path)
                    results.append(result)

                    print(f"\n{filename}")
                    print(
                        f"  Rows: {result['total_rows']:,}"
                    )
                    print(
                        f"  Exact duplicate rows: "
                        f"{result['exact_duplicate_rows']:,}"
                    )
                    print(
                        f"  Duplicate ID groups: "
                        f"{result['duplicate_id_groups']:,}"
                    )
                    print(
                        f"  Conflicting ID groups: "
                        f"{result['conflicting_id_groups']:,}"
                    )

                    if result["sample_conflicting_ids"]:
                        print(
                            "  Sample conflicting IDs: "
                            f"{result['sample_conflicting_ids']}"
                        )

    print("\n" + "=" * 65)
    print(f"Files inspected: {len(results)}")

    print(
        "Total exact duplicate rows:",
        sum(r["exact_duplicate_rows"] for r in results),
    )

    print(
        "Total conflicting ID groups across files:",
        sum(r["conflicting_id_groups"] for r in results),
    )

    print("\nINSPECTION COMPLETED")


if __name__ == "__main__":
    main()
