
from pathlib import Path
import json

import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
REPORT_DIR = ROOT / "reports"

THERMAL_FILE = RAW_DIR / "thermal_packets.csv"
WEATHER_FILE = RAW_DIR / "weather_packets.csv"


def load_data():

    thermal = pd.read_csv(THERMAL_FILE)
    weather = pd.read_csv(WEATHER_FILE)

    return thermal, weather


def count_values(series):

    counts = series.fillna("MISSING").astype(str).value_counts()

    return {
        str(key): int(value)
        for key, value in counts.items()
    }


def analyze_thermal(thermal):

    report = {}

    for source_id, group in thermal.groupby("source_id"):

        report[str(source_id)] = {
            "total_packets": int(len(group)),

            "missing_thermal_values": int(
                group["thermal_value"].isna().sum()
            ),

            "quality_hint_distribution": count_values(
                group["quality_hint"]
            ),

            "thermal_unit_distribution": count_values(
                group["thermal_unit"]
            ),

            "unique_cells": int(
                group["cell_id"].nunique()
            ),

            "duplicate_packet_ids": int(
                group["packet_id"].duplicated().sum()
            ),

            "arrival_delay": {
                "minimum_steps": int(
                    (group["available_step"] -
                     group["event_step"]).min()
                ),

                "average_steps": round(
                    float(
                        (group["available_step"] -
                         group["event_step"]).mean()
                    ),
                    2,
                ),

                "maximum_steps": int(
                    (group["available_step"] -
                     group["event_step"]).max()
                ),
            },
        }

    return report


def analyze_weather(weather):

    report = {}

    for station_id, group in weather.groupby("station_id"):

        delay = (
            group["available_step"] -
            group["event_step"]
        )

        report[str(station_id)] = {
            "total_packets": int(len(group)),

            "missing_values": {
                str(column): int(group[column].isna().sum())
                for column in [
                    "wind_speed",
                    "wind_from_deg",
                    "temp_c",
                    "humidity_pct",
                ]
            },

            "speed_unit_distribution": count_values(
                group["speed_unit"]
            ),

            "arrival_delay": {
                "minimum_steps": int(delay.min()),
                "average_steps": round(float(delay.mean()), 2),
                "maximum_steps": int(delay.max()),
            },
        }

    return report


def main():

    print("\nTHE BLACKOUT SENSOR QUALITY ANALYSIS")
    print("=" * 45)

    thermal, weather = load_data()

    thermal_report = analyze_thermal(thermal)
    weather_report = analyze_weather(weather)

    final_report = {
        "project": "THE BLACKOUT",
        "analysis": "Sensor Data Quality",
        "scope": "Synthetic benchmark data",
        "thermal_sources": thermal_report,
        "weather_stations": weather_report,
    }

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    output_path = (
        REPORT_DIR / "sensor_quality_report.json"
    )

    with open(
        output_path,
        "w",
        encoding="utf-8",
    ) as file:

        json.dump(
            final_report,
            file,
            indent=4,
        )

    print("\nTHERMAL SOURCES")

    for source, details in thermal_report.items():

        print(
            f"{source}: "
            f"{details['total_packets']:,} packets, "
            f"{details['unique_cells']:,} unique cells"
        )

    print("\nWEATHER STATIONS")

    for station, details in weather_report.items():

        print(
            f"{station}: "
            f"{details['total_packets']:,} packets"
        )

    print("\nREPORT SAVED:")
    print(output_path)

    print("\nSENSOR QUALITY ANALYSIS COMPLETED")


if __name__ == "__main__":
    main()
