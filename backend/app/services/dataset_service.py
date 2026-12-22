import json
from pathlib import Path
from typing import Any

import pandas as pd

from app.config import DATA_RAW, MANIFEST_PATH, REPORTS


def _load_json(path: Path) -> Any:
    if not path.exists():
        return None

    try:
        with open(path, "r", encoding="utf-8") as file:
            return json.load(file)
    except json.JSONDecodeError as error:
        raise ValueError(
            f"Invalid JSON in report file '{path.name}': {error.msg} (line {error.lineno})."
        ) from error


def _load_csv_records(filename: str) -> list[dict[str, Any]]:
    path = DATA_RAW / filename

    if not path.exists():
        raise FileNotFoundError(f"Required dataset file not found: {filename}")

    try:
        df = pd.read_csv(path)
    except (pd.errors.EmptyDataError, pd.errors.ParserError) as error:
        raise ValueError(f"Invalid CSV file '{filename}': {error}") from error

    return df.fillna("").to_dict(orient="records")


def _summarize_quality_hints(distribution: dict[str, int]) -> dict[str, Any]:
    bins = [
        ("0.00–0.20", 0.0, 0.2),
        ("0.20–0.40", 0.2, 0.4),
        ("0.40–0.60", 0.4, 0.6),
        ("0.60–0.80", 0.6, 0.8),
        ("0.80–0.99", 0.8, 1.0),
    ]
    bucket_counts = {label: 0 for label, _, _ in bins}
    bucket_counts["1.00"] = 0
    missing_count = 0

    weighted_sum = 0.0
    numeric_total = 0
    min_val: float | None = None
    max_val: float | None = None

    for raw_key, count in distribution.items():
        try:
            value = float(raw_key)
        except (TypeError, ValueError):
            missing_count += int(count)
            continue

        numeric_total += int(count)
        weighted_sum += value * int(count)
        min_val = value if min_val is None else min(min_val, value)
        max_val = value if max_val is None else max(max_val, value)

        if value >= 1.0:
            bucket_counts["1.00"] += int(count)
        else:
            for label, low, high in bins:
                if low <= value < high:
                    bucket_counts[label] += int(count)
                    break

    return {
        "min": round(min_val, 3) if min_val is not None else None,
        "max": round(max_val, 3) if max_val is not None else None,
        "mean": round(weighted_sum / numeric_total, 3) if numeric_total > 0 else None,
        "exact_one_count": bucket_counts["1.00"],
        "missing_count": missing_count,
        "bins": bucket_counts,
    }


def _summarize_sensor_quality(raw_report: dict[str, Any] | None) -> dict[str, Any] | None:
    if not raw_report:
        return None

    thermal_sources: dict[str, Any] = {}
    for source_id, info in raw_report.get("thermal_sources", {}).items():
        quality_summary = _summarize_quality_hints(
            info.get("quality_hint_distribution", {})
        )
        thermal_sources[source_id] = {
            "total_packets": info.get("total_packets", 0),
            "missing_thermal_values": info.get("missing_thermal_values", 0),
            "unique_cells": info.get("unique_cells", 0),
            "duplicate_packet_ids": info.get("duplicate_packet_ids", 0),
            "thermal_unit_distribution": info.get("thermal_unit_distribution", {}),
            "arrival_delay": info.get("arrival_delay", {}),
            "quality_hint_summary": quality_summary,
        }

    weather_stations = raw_report.get("weather_stations", {})
    total_weather_packets = 0
    missing_totals: dict[str, int] = {}
    speed_unit_totals: dict[str, int] = {}
    delay_weighted_sum = 0.0
    delay_min: int | None = None
    delay_max: int | None = None

    for station_info in weather_stations.values():
        packets = int(station_info.get("total_packets", 0))
        total_weather_packets += packets

        for col, cnt in station_info.get("missing_values", {}).items():
            missing_totals[col] = missing_totals.get(col, 0) + int(cnt)

        for unit, cnt in station_info.get("speed_unit_distribution", {}).items():
            speed_unit_totals[unit] = speed_unit_totals.get(unit, 0) + int(cnt)

        delay = station_info.get("arrival_delay", {})
        if "minimum_steps" in delay:
            s_min = int(delay["minimum_steps"])
            delay_min = s_min if delay_min is None else min(delay_min, s_min)
        if "maximum_steps" in delay:
            s_max = int(delay["maximum_steps"])
            delay_max = s_max if delay_max is None else max(delay_max, s_max)
        if "average_steps" in delay:
            delay_weighted_sum += float(delay["average_steps"]) * packets

    return {
        "project": raw_report.get("project"),
        "analysis": raw_report.get("analysis"),
        "scope": raw_report.get("scope"),
        "thermal_sources": thermal_sources,
        "weather_summary": {
            "station_count": len(weather_stations),
            "total_packets": total_weather_packets,
            "missing_values": missing_totals,
            "speed_unit_distribution": speed_unit_totals,
            "arrival_delay": {
                "minimum_steps": delay_min,
                "average_steps": (
                    round(delay_weighted_sum / total_weather_packets, 2)
                    if total_weather_packets > 0
                    else None
                ),
                "maximum_steps": delay_max,
            },
        },
        "weather_stations": weather_stations,
    }


def load_manifest() -> dict[str, Any]:
    manifest = _load_json(MANIFEST_PATH)
    if manifest is None:
        raise FileNotFoundError(
            "Dataset manifest not found. Run build_dataset_manifest.py first."
        )
    return manifest


def get_dataset_status() -> dict[str, Any]:
    manifest = load_manifest()
    files = manifest.get("files", {})

    total = len(files)
    found = sum(1 for item in files.values() if item.get("exists"))

    return {
        "project": manifest.get("project"),
        "data_type": manifest.get("data_type"),
        "status": "ready" if total > 0 and found == total else "incomplete",
        "files_found": found,
        "files_expected": total,
        "grid": manifest.get("grid"),
        "simulation": manifest.get("simulation"),
    }


def get_scenarios() -> dict[str, Any]:
    manifest = load_manifest()
    return manifest.get("scenarios", {})


def get_file_inventory() -> dict[str, Any]:
    manifest = load_manifest()
    return manifest.get("files", {})


def get_quality_reports() -> dict[str, Any]:
    # Preserve existing keys (including checkpoint_validation -> checkpoint_engine_report.json)
    # for backward compatibility, and expose additional existing reports under explicit keys.
    report_files = {
        "dataset_inspection": "dataset_inspection.json",
        "checkpoint_validation": "checkpoint_engine_report.json",
        "checkpoint_engine": "checkpoint_engine_report.json",
        "checkpoint_integrity": "checkpoint_validation.json",
        "checkpoint_cleaning": "checkpoint_cleaning_report.json",
        "reference_validation": "reference_validation_report.json",
        "reference_audit": "reference_data_audit.json",
        "calibration_inspection": "calibration_inspection_report.json",
        "scenario_metadata": "scenario_metadata_report.json",
        "reference_cleaning": "reference_cleaning_report.json",
    }

    loaded_cache: dict[str, Any] = {}
    results: dict[str, Any] = {}

    for key, filename in report_files.items():
        if filename not in loaded_cache:
            loaded_cache[filename] = _load_json(REPORTS / filename)
        results[key] = loaded_cache[filename]

    raw_sensor_quality = _load_json(REPORTS / "sensor_quality_report.json")
    results["sensor_quality"] = _summarize_sensor_quality(raw_sensor_quality)

    return results


def get_sensor_sources() -> list[dict[str, Any]]:
    return _load_csv_records("sensor_sources.csv")


def get_checkpoints() -> list[dict[str, Any]]:
    return _load_csv_records("checkpoints.csv")