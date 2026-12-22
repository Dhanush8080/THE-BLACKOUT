
from pathlib import Path
import json
import pandas as pd
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
REPORTS = ROOT / "reports"

REPORTS.mkdir(parents=True, exist_ok=True)

FILES = {
    "thermal_packets": "thermal_packets.csv",
    "weather_packets": "weather_packets.csv",
    "calibration_truth": "calibration_truth.csv",
    "checkpoints": "checkpoints.csv",
    "scenario_catalog": "scenario_catalog.csv",
    "sensor_sources": "sensor_sources.csv",
    "terrain": "core_reference/terrain.csv",
    "reference_weather": "core_reference/weather.csv",
    "resources": "core_reference/resources.csv",
    "historical_transitions": "core_reference/historical_transitions.csv",
}

EXPECTED_COLUMNS = {
    "thermal_packets": [
        "scenario_id", "packet_id", "source_id", "cell_id",
        "event_step", "available_step", "thermal_value",
        "thermal_unit", "quality_hint"
    ],
    "weather_packets": [
        "scenario_id", "packet_id", "station_id",
        "event_step", "available_step", "x_m", "y_m",
        "wind_speed", "speed_unit", "wind_from_deg",
        "temp_c", "humidity_pct"
    ],
    "calibration_truth": [
        "scenario_id", "cutoff_step", "cell_id",
        "burning_now", "affected_now",
        "new_affected_3", "new_affected_6", "burnable"
    ],
    "checkpoints": [
        "scenario_id", "cutoff_step", "cutoff_minute",
        "forecast_horizon_steps_1",
        "forecast_horizon_steps_2"
    ],
    "scenario_catalog": [
        "scenario_id", "split", "initial_step",
        "last_truth_step", "initial_ignition_cell"
    ],
}

report = {
    "project": "THE BLACKOUT",
    "files": {},
    "checks": [],
    "errors": [],
    "warnings": [],
}

def add_check(name, passed, details):
    report["checks"].append({
        "name": name,
        "passed": bool(passed),
        "details": details,
    })

def inspect_file(name, relative_path):
    path = RAW / relative_path

    if not path.exists():
        report["errors"].append(
            f"Missing file: {relative_path}"
        )
        return None

    df = pd.read_csv(path)

    missing_columns = [
        col for col in EXPECTED_COLUMNS.get(name, [])
        if col not in df.columns
    ]

    report["files"][name] = {
        "path": relative_path,
        "rows": int(len(df)),
        "columns": list(df.columns),
        "missing_values": {
            col: int(count)
            for col, count in df.isna().sum().items()
            if count > 0
        },
        "exact_duplicate_rows": int(
            df.duplicated().sum()
        ),
        "missing_expected_columns": missing_columns,
    }

    add_check(
        f"{name}: expected columns",
        len(missing_columns) == 0,
        f"Missing columns: {missing_columns}",
    )

    if df.empty:
        report["warnings"].append(
            f"{name} contains no records."
        )

    return df

data = {}

for name, path in FILES.items():
    data[name] = inspect_file(name, path)

# Scenario validation

catalog = data["scenario_catalog"]

if catalog is not None:
    scenarios = sorted(
        catalog["scenario_id"].astype(str).unique()
    )

    add_check(
        "Three expected scenarios",
        scenarios == ["BLIND01", "BLIND02", "CAL01"],
        str(scenarios),
    )

# Grid validation

terrain = data["terrain"]

if terrain is not None:
    unique_cells = terrain["cell_id"].nunique()
    unique_x = terrain["x_m"].nunique()
    unique_y = terrain["y_m"].nunique()

    add_check(
        "64 x 64 terrain coordinate grid",
        unique_x == 64 and unique_y == 64,
        f"X={unique_x}, Y={unique_y}",
    )

    add_check(
        "4096 unique terrain cells",
        unique_cells == 4096,
        f"Unique cells={unique_cells}",
    )

    report["files"]["terrain"]["sentinel_values"] = {
        col: int((terrain[col] == -999).sum())
        for col in terrain.select_dtypes(
            include=np.number
        ).columns
    }

# Packet timing validation

for name in ["thermal_packets", "weather_packets"]:
    df = data[name]

    if df is None:
        continue

    invalid_timing = int(
        (df["available_step"] < df["event_step"]).sum()
    )

    delay = (
        df["available_step"] - df["event_step"]
    )

    report["files"][name]["timing"] = {
        "event_step_min": int(df["event_step"].min()),
        "event_step_max": int(df["event_step"].max()),
        "available_step_min": int(
            df["available_step"].min()
        ),
        "available_step_max": int(
            df["available_step"].max()
        ),
        "arrival_delay_distribution": {
            str(k): int(v)
            for k, v in delay.value_counts().sort_index().items()
        },
        "invalid_arrival_records": invalid_timing,
    }

    add_check(
        f"{name}: arrival is not before event",
        invalid_timing == 0,
        f"Invalid records={invalid_timing}",
    )

# Checkpoint validation

checkpoints = data["checkpoints"]

if checkpoints is not None:
    expected_steps = [18, 30, 42, 54, 66]

    for scenario in ["CAL01", "BLIND01", "BLIND02"]:
        actual = sorted(
            checkpoints.loc[
                checkpoints["scenario_id"] == scenario,
                "cutoff_step"
            ].tolist()
        )

        add_check(
            f"{scenario}: checkpoint steps",
            actual == expected_steps,
            str(actual),
        )

# Thermal packet identifiers

thermal = data["thermal_packets"]

if thermal is not None:
    duplicate_ids = int(
        thermal["packet_id"].duplicated().sum()
    )

    report["files"]["thermal_packets"][
        "duplicate_packet_ids"
    ] = duplicate_ids

# Weather packet identifiers

weather = data["weather_packets"]

if weather is not None:
    duplicate_ids = int(
        weather["packet_id"].duplicated().sum()
    )

    report["files"]["weather_packets"][
        "duplicate_packet_ids"
    ] = duplicate_ids

# Resource validation

resources = data["resources"]

if resources is not None:
    add_check(
        "Six response units",
        len(resources) == 6,
        f"Units={len(resources)}",
    )

# Calibration truth validation

truth = data["calibration_truth"]

if truth is not None:
    valid_labels = [
        "burning_now",
        "affected_now",
        "new_affected_3",
        "new_affected_6",
        "burnable",
    ]

    label_checks = {}

    for col in valid_labels:
        values = sorted(truth[col].dropna().unique())
        label_checks[col] = values

    report["files"]["calibration_truth"][
        "label_values"
    ] = label_checks

# Save report

report["summary"] = {
    "total_files_expected": len(FILES),
    "files_found": len(report["files"]),
    "checks_passed": sum(
        item["passed"] for item in report["checks"]
    ),
    "checks_failed": sum(
        not item["passed"] for item in report["checks"]
    ),
    "errors": len(report["errors"]),
    "warnings": len(report["warnings"]),
}

output = REPORTS / "dataset_inspection.json"
def convert_numpy_types(value):
    if isinstance(value, np.generic):
        return value.item()

    raise TypeError(
        f"Unsupported JSON value: {type(value).__name__}"
    )


with open(output, "w", encoding="utf-8") as file:
    json.dump(
        report,
        file,
        indent=4,
        default=convert_numpy_types,
    )

print("\nTHE BLACKOUT: DATASET INSPECTION")
print("=" * 45)

print(
    f"Files found: {report['summary']['files_found']}/"
    f"{report['summary']['total_files_expected']}"
)

print(
    f"Checks passed: {report['summary']['checks_passed']}"
)

print(
    f"Checks failed: {report['summary']['checks_failed']}"
)

print("\nCHECK RESULTS")

for item in report["checks"]:
    status = "PASS" if item["passed"] else "FAIL"
    print(f"[{status}] {item['name']}: {item['details']}")

print("\nERRORS")

for error in report["errors"]:
    print(error)

print("\nWARNINGS")

for warning in report["warnings"]:
    print(warning)

print(f"\nReport saved: {output}")

if report["summary"]["errors"] > 0:
    raise SystemExit("Dataset inspection found missing files.")

print("\nDATASET INSPECTION COMPLETED")
