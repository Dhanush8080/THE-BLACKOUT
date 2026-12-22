from pathlib import Path
import pandas as pd
import json

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
REPORTS = ROOT / "reports"

def file_info(path):
    if not path.exists():
        return {
            "exists": False
        }

    df = pd.read_csv(path)

    return {
        "exists": True,
        "rows": int(len(df)),
        "columns": list(df.columns),
        "missing_values": {
            str(k): int(v)
            for k, v in df.isna().sum().items()
            if v > 0
        },
    }


def main():
    print("\nBUILDING DATASET MANIFEST")
    print("=" * 50)

    manifest = {
        "project": "THE BLACKOUT",
        "data_type": "synthetic benchmark",
        "grid": {
            "width": 64,
            "height": 64,
            "cell_count": 4096,
            "cell_resolution_m": 100,
        },
        "simulation": {
            "step_minutes": 10,
            "forecast_horizons_steps": [3, 6],
        },
        "scenarios": {},
        "files": {},
    }

    catalog = pd.read_csv(RAW / "scenario_catalog.csv")

    for _, row in catalog.iterrows():
        scenario = row["scenario_id"]

        manifest["scenarios"][scenario] = {
            "split": row["split"],
            "initial_step": int(row["initial_step"]),
            "last_truth_step": int(row["last_truth_step"]),
            "initial_ignition_cell": row["initial_ignition_cell"],
        }

    paths = {
        "thermal_packets": RAW / "thermal_packets.csv",
        "weather_packets": RAW / "weather_packets.csv",
        "calibration_truth": RAW / "calibration_truth.csv",
        "checkpoints": RAW / "checkpoints.csv",
        "scenario_catalog": RAW / "scenario_catalog.csv",
        "sensor_sources": RAW / "sensor_sources.csv",
        "terrain_cleaned": PROCESSED / "core_reference" / "terrain.csv",
        "weather_reference_cleaned": PROCESSED / "core_reference" / "weather.csv",
        "historical_transitions_cleaned": PROCESSED / "core_reference" / "historical_transitions.csv",
        "resources": RAW / "core_reference" / "resources.csv",
    }

    for name, path in paths.items():
        manifest["files"][name] = file_info(path)

        info = manifest["files"][name]
        status = "FOUND" if info["exists"] else "MISSING"

        print(f"[{status}] {name}")

    REPORTS.mkdir(parents=True, exist_ok=True)

    output = REPORTS / "dataset_manifest.json"

    with open(output, "w", encoding="utf-8") as file:
        json.dump(manifest, file, indent=4, default=str)

    print("\nScenarios:", list(manifest["scenarios"].keys()))
    print("Manifest saved:", output)
    print("\nDATASET MANIFEST COMPLETED")


if __name__ == "__main__":
    main()