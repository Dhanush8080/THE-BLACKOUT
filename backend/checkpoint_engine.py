
from pathlib import Path
import argparse
import json

import pandas as pd


# ==================================================
# 1. PATHS AND CONFIGURATION
# ==================================================

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"

OUTPUT_DIR = (
    ROOT / "data" / "processed" / "checkpoints"
)

REPORT_DIR = ROOT / "reports"

THERMAL_FILE = RAW_DIR / "thermal_packets.csv"
WEATHER_FILE = RAW_DIR / "weather_packets.csv"
CHECKPOINT_FILE = RAW_DIR / "checkpoints.csv"
SCENARIO_FILE = RAW_DIR / "scenario_catalog.csv"

SCENARIOS = ["CAL01", "BLIND01", "BLIND02"]


# ==================================================
# 2. LOAD DATA
# ==================================================

def load_inputs():

    required_files = [
        THERMAL_FILE,
        WEATHER_FILE,
        CHECKPOINT_FILE,
        SCENARIO_FILE,
    ]

    for path in required_files:
        if not path.exists():
            raise FileNotFoundError(
                f"Required file not found: {path}"
            )

    thermal = pd.read_csv(THERMAL_FILE)
    weather = pd.read_csv(WEATHER_FILE)
    checkpoints = pd.read_csv(CHECKPOINT_FILE)
    scenarios = pd.read_csv(SCENARIO_FILE)

    return thermal, weather, checkpoints, scenarios


# ==================================================
# 3. VALIDATE INPUT STRUCTURE
# ==================================================

def validate_inputs(
    thermal,
    weather,
    checkpoints,
    scenarios,
):

    required_thermal = {
        "scenario_id",
        "packet_id",
        "source_id",
        "cell_id",
        "event_step",
        "available_step",
        "thermal_value",
        "thermal_unit",
        "quality_hint",
    }

    required_weather = {
        "scenario_id",
        "packet_id",
        "station_id",
        "event_step",
        "available_step",
        "x_m",
        "y_m",
        "wind_speed",
        "speed_unit",
        "wind_from_deg",
        "temp_c",
        "humidity_pct",
    }

    required_checkpoints = {
        "scenario_id",
        "cutoff_step",
        "cutoff_minute",
    }

    required_scenarios = {
        "scenario_id",
        "split",
    }

    checks = [
        (thermal, required_thermal, "thermal_packets"),
        (weather, required_weather, "weather_packets"),
        (checkpoints, required_checkpoints, "checkpoints"),
        (scenarios, required_scenarios, "scenario_catalog"),
    ]

    for frame, required, name in checks:

        missing = required - set(frame.columns)

        if missing:
            raise ValueError(
                f"{name} missing columns: {sorted(missing)}"
            )

    for name, frame in [
        ("thermal_packets", thermal),
        ("weather_packets", weather),
    ]:

        for column in ["event_step", "available_step"]:

            frame[column] = pd.to_numeric(
                frame[column],
                errors="raise",
            )

            if frame[column].isna().any():
                raise ValueError(
                    f"{name} contains missing {column} values."
                )

            if (frame[column] < 0).any():
                raise ValueError(
                    f"{name} contains negative {column} values."
                )

        invalid = (
            frame["available_step"]
            < frame["event_step"]
        )

        if invalid.any():
            raise ValueError(
                f"{name} has packets available before measurement."
            )


# ==================================================
# 4. CHECKPOINT FILTERING
# ==================================================

def filter_packets(
    frame,
    scenario_id,
    cutoff_step,
):

    scenario_data = frame[
        frame["scenario_id"] == scenario_id
    ].copy()

    # Packets whose measurement happened by checkpoint
    observed_by_cutoff = scenario_data[
        scenario_data["event_step"] <= cutoff_step
    ]

    # Packets received by checkpoint
    available_by_cutoff = scenario_data[
        scenario_data["available_step"] <= cutoff_step
    ]

    # Correct information set:
    # A packet is usable only after it has arrived.
    usable = available_by_cutoff.copy()

    # Count packets that measured earlier but arrived later.
    delayed_excluded = observed_by_cutoff[
        observed_by_cutoff["available_step"] > cutoff_step
    ]

    # Packets measured after the selected checkpoint.
    future_event_packets = usable[
        usable["event_step"] > cutoff_step
    ]

    return {
        "usable": usable,
        "delayed_excluded": delayed_excluded,
        "future_event_packets": future_event_packets,
        "scenario_total": len(scenario_data),
    }


# ==================================================
# 5. PROCESS ONE CHECKPOINT
# ==================================================

def process_checkpoint(
    thermal,
    weather,
    scenario_id,
    cutoff_step,
    cutoff_minute,
):

    thermal_result = filter_packets(
        thermal,
        scenario_id,
        cutoff_step,
    )

    weather_result = filter_packets(
        weather,
        scenario_id,
        cutoff_step,
    )

    thermal_output = thermal_result["usable"]
    weather_output = weather_result["usable"]

    checkpoint_name = (
        f"{scenario_id}_step_{cutoff_step:03d}"
    )

    checkpoint_dir = OUTPUT_DIR / scenario_id

    checkpoint_dir.mkdir(
        parents=True,
        exist_ok=True,
    )

    thermal_path = (
        checkpoint_dir
        / f"{checkpoint_name}_thermal.csv"
    )

    weather_path = (
        checkpoint_dir
        / f"{checkpoint_name}_weather.csv"
    )

    thermal_output.to_csv(
        thermal_path,
        index=False,
    )

    weather_output.to_csv(
        weather_path,
        index=False,
    )

    report = {
        "scenario_id": scenario_id,
        "cutoff_step": int(cutoff_step),
        "cutoff_minute": int(cutoff_minute),

        "filter_rule": (
            "available_step <= cutoff_step"
        ),

        "thermal": {
            "total_scenario_packets":
                thermal_result["scenario_total"],

            "usable_packets":
                len(thermal_output),

            "delayed_packets_excluded":
                len(thermal_result["delayed_excluded"]),

            "future_event_packets_available":
                len(thermal_result["future_event_packets"]),

            "unique_sources":
                int(thermal_output["source_id"].nunique()),

            "unique_cells_observed":
                int(thermal_output["cell_id"].nunique()),

            "source_distribution": {
                str(key): int(value)
                for key, value in
                thermal_output["source_id"].value_counts().items()
            },
        },

        "weather": {
            "total_scenario_packets":
                weather_result["scenario_total"],

            "usable_packets":
                len(weather_output),

            "delayed_packets_excluded":
                len(weather_result["delayed_excluded"]),

            "future_event_packets_available":
                len(weather_result["future_event_packets"]),

            "unique_stations":
                int(weather_output["station_id"].nunique()),
        },

        "outputs": {
            "thermal_file": str(thermal_path.relative_to(ROOT)),
            "weather_file": str(weather_path.relative_to(ROOT)),
        },
    }

    return report


# ==================================================
# 6. PROCESS ALL CHECKPOINTS
# ==================================================

def run_engine(
    thermal,
    weather,
    checkpoints,
    scenarios,
):

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    available_scenarios = set(
        scenarios["scenario_id"].astype(str)
    )

    if available_scenarios != set(SCENARIOS):
        raise ValueError(
            "Scenario catalog does not match expected scenarios."
        )

    reports = []

    for scenario_id in SCENARIOS:

        scenario_checkpoints = checkpoints[
            checkpoints["scenario_id"] == scenario_id
        ].sort_values("cutoff_step")

        if scenario_checkpoints.empty:
            raise ValueError(
                f"No checkpoints found for {scenario_id}"
            )

        print(f"\nProcessing {scenario_id}")

        for _, checkpoint in scenario_checkpoints.iterrows():

            cutoff_step = int(checkpoint["cutoff_step"])
            cutoff_minute = int(checkpoint["cutoff_minute"])

            result = process_checkpoint(
                thermal,
                weather,
                scenario_id,
                cutoff_step,
                cutoff_minute,
            )

            reports.append(result)

            print(
                f"  Step {cutoff_step:03d} | "
                f"Thermal: {result['thermal']['usable_packets']} | "
                f"Weather: {result['weather']['usable_packets']}"
            )

    final_report = {
        "project": "THE BLACKOUT",
        "engine": "Checkpoint Data Engine",
        "scenarios_processed": SCENARIOS,
        "checkpoint_count": len(reports),
        "filter_rule": "available_step <= cutoff_step",
        "checkpoints": reports,
    }

    report_path = (
        REPORT_DIR / "checkpoint_engine_report.json"
    )

    with open(
        report_path,
        "w",
        encoding="utf-8",
    ) as file:

        json.dump(
            final_report,
            file,
            indent=4,
        )

    return report_path, reports


# ==================================================
# 7. COMMAND LINE
# ==================================================


def main():

    parser = argparse.ArgumentParser(
        description="THE BLACKOUT checkpoint data engine"
    )

    parser.add_argument(
        "--scenario",
        choices=SCENARIOS,
        help="Process one scenario only.",
    )

    args = parser.parse_args()

    selected_scenarios = (
        [args.scenario] if args.scenario else SCENARIOS.copy()
    )

    print("\nTHE BLACKOUT CHECKPOINT ENGINE")
    print("=" * 45)

    thermal, weather, checkpoints, scenarios = load_inputs()

    validate_inputs(
        thermal,
        weather,
        checkpoints,
        scenarios,
    )

    thermal = thermal[
        thermal["scenario_id"].isin(selected_scenarios)
    ].copy()

    weather = weather[
        weather["scenario_id"].isin(selected_scenarios)
    ].copy()

    checkpoints = checkpoints[
        checkpoints["scenario_id"].isin(selected_scenarios)
    ].copy()

    scenarios = scenarios[
        scenarios["scenario_id"].isin(selected_scenarios)
    ].copy()

    report_path, reports = run_engine(
        thermal,
        weather,
        checkpoints,
        scenarios,
    )

    print("\n" + "=" * 45)
    print("CHECKPOINT ENGINE RESULTS")
    print("=" * 45)

    print(f"Checkpoints processed: {len(reports)}")

    total_thermal = sum(
        item["thermal"]["usable_packets"]
        for item in reports
    )

    total_weather = sum(
        item["weather"]["usable_packets"]
        for item in reports
    )

    print(f"Usable thermal packet records: {total_thermal:,}")
    print(f"Usable weather packet records: {total_weather:,}")

    print(f"\nReport saved: {report_path}")
    print("\nCHECKPOINT ENGINE COMPLETED")

if __name__ == "__main__":
    main()