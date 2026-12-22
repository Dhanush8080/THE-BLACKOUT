
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed" / "checkpoints"

FILES = [
    RAW / "core_reference" / "terrain.csv",
    RAW / "core_reference" / "weather.csv",
    RAW / "core_reference" / "historical_transitions.csv",
    RAW / "core_reference" / "resources.csv",
    RAW / "sensor_sources.csv",
    RAW / "scenario_catalog.csv",
    RAW / "calibration_truth.csv",
    PROCESSED / "CAL01" / "CAL01_step_018_thermal.csv",
    PROCESSED / "CAL01" / "CAL01_step_018_weather.csv",
]


def main():

    print("\nTHE BLACKOUT REFERENCE DATA INSPECTION")
    print("=" * 65)

    for path in FILES:

        print(f"\nFILE: {path.relative_to(ROOT)}")
        print("-" * 65)

        if not path.exists():
            print("FILE NOT FOUND")
            continue

        df = pd.read_csv(path)

        print(f"Rows: {len(df):,}")
        print(f"Columns: {len(df.columns)}")

        print("\nCOLUMN NAMES AND TYPES:")

        for column, dtype in df.dtypes.items():
            print(f"  {column}: {dtype}")

        print("\nFIRST 2 ROWS:")
        print(df.head(2).to_string(index=False))

        print("\nMISSING VALUES:")

        missing = df.isna().sum()
        missing = missing[missing > 0]

        if missing.empty:
            print("  None")
        else:
            for column, count in missing.items():
                print(f"  {column}: {count}")


if __name__ == "__main__":
    main()
