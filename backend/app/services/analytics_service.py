from functools import lru_cache
from pathlib import Path
from typing import Any

import pandas as pd

from app.config import DATA_PROCESSED, DATA_RAW, REPORTS
from app.services.dataset_service import _load_json, _summarize_quality_hints

CHECKPOINT_DIR = DATA_PROCESSED / "checkpoints"
PROC_CORE_DIR = DATA_PROCESSED / "core_reference"
RAW_CORE_DIR = DATA_RAW / "core_reference"


@lru_cache(maxsize=64)
def _read_csv_cached(path_str: str) -> pd.DataFrame:
    path = Path(path_str)
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path.name}")
    try:
        return pd.read_csv(path)
    except (pd.errors.EmptyDataError, pd.errors.ParserError) as error:
        raise ValueError(f"Invalid CSV file '{path.name}': {error}") from error


def _read_csv(path: Path) -> pd.DataFrame:
    return _read_csv_cached(str(path.resolve()))


def _valid_scenarios() -> list[str]:
    df = _read_csv(DATA_RAW / "scenario_catalog.csv")
    return [str(v) for v in df["scenario_id"].tolist()]


def _valid_sources() -> list[str]:
    df = _read_csv(DATA_RAW / "sensor_sources.csv")
    return [str(v) for v in df["source_id"].tolist()]


def _valid_cutoffs() -> list[int]:
    df = _read_csv(DATA_RAW / "checkpoints.csv")
    return sorted({int(v) for v in df["cutoff_step"].tolist()})


def _validate_filters(
    scenario_id: str | None = None,
    source_id: str | None = None,
    cutoff_step: int | None = None,
    dataset: str | None = None,
) -> None:
    if scenario_id is not None:
        allowed = _valid_scenarios()
        if scenario_id not in allowed:
            raise ValueError(
                f"Unknown scenario_id '{scenario_id}'. Valid values: {allowed}."
            )
    if source_id is not None:
        allowed = _valid_sources()
        if source_id not in allowed:
            raise ValueError(
                f"Unknown source_id '{source_id}'. Valid values: {allowed}."
            )
    if cutoff_step is not None:
        allowed = _valid_cutoffs()
        if cutoff_step not in allowed:
            raise ValueError(
                f"Unknown cutoff_step '{cutoff_step}'. Valid values: {allowed}."
            )
    if dataset is not None and dataset not in {"thermal", "weather"}:
        raise ValueError("Parameter 'dataset' must be 'thermal' or 'weather'.")


def _load_packet_frame(
    dataset: str,
    scenario_id: str | None = None,
    source_id: str | None = None,
    cutoff_step: int | None = None,
) -> tuple[pd.DataFrame, str]:
    """Read raw packet CSV or cleaned checkpoint CSV(s) strictly enforcing cutoff."""
    if cutoff_step is not None:
        target_scenarios = [scenario_id] if scenario_id else _valid_scenarios()
        frames: list[pd.DataFrame] = []
        for scen in target_scenarios:
            filename = f"{scen}_step_{cutoff_step:03d}_{dataset}.csv"
            frames.append(_read_csv(CHECKPOINT_DIR / scen / filename))
        df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
        # Defensive assertion: never leak packets arriving after cutoff_step
        if not df.empty and "available_step" in df.columns:
            df = df[df["available_step"] <= cutoff_step]
        scope = "cleaned_checkpoint"
    else:
        raw_file = "thermal_packets.csv" if dataset == "thermal" else "weather_packets.csv"
        df = _read_csv(DATA_RAW / raw_file)
        if scenario_id is not None:
            df = df[df["scenario_id"] == scenario_id]
        scope = "raw"

    if dataset == "thermal" and source_id is not None and not df.empty:
        df = df[df["source_id"] == source_id]

    return df, scope


def _compute_delay_stats(df: pd.DataFrame) -> dict[str, Any]:
    if df.empty or "available_step" not in df.columns or "event_step" not in df.columns:
        return {
            "count": 0,
            "min": None,
            "p25": None,
            "median": None,
            "mean": None,
            "p75": None,
            "p90": None,
            "max": None,
            "std": None,
        }

    delay = (df["available_step"] - df["event_step"]).astype(float)
    std_val = delay.std(ddof=1)
    return {
        "count": int(len(delay)),
        "min": int(delay.min()),
        "p25": round(float(delay.quantile(0.25)), 2),
        "median": round(float(delay.median()), 2),
        "mean": round(float(delay.mean()), 2),
        "p75": round(float(delay.quantile(0.75)), 2),
        "p90": round(float(delay.quantile(0.90)), 2),
        "max": int(delay.max()),
        "std": round(float(std_val), 2) if pd.notna(std_val) else 0.0,
    }


def _series_counts(series: pd.Series) -> dict[str, int]:
    counts = series.fillna("MISSING").astype(str).value_counts()
    return {str(k): int(v) for k, v in counts.items()}


def _int_step_counts(series: pd.Series) -> list[dict[str, int]]:
    if series.empty:
        return []
    vc = series.astype(int).value_counts().sort_index()
    return [{"step": int(step), "count": int(count)} for step, count in vc.items()]


def _dataset_file_stats(df: pd.DataFrame) -> dict[str, Any]:
    missing_values = {
        str(col): int(cnt)
        for col, cnt in df.isna().sum().items()
        if int(cnt) > 0
    }
    exact_dups = int(df.duplicated().sum())
    dup_packet_ids = (
        int(df["packet_id"].duplicated().sum()) if "packet_id" in df.columns else None
    )
    num_cols = df.select_dtypes(include="number").columns
    sentinels = {
        str(col): int((df[col] == -999).sum())
        for col in num_cols
        if int((df[col] == -999).sum()) > 0
    }
    return {
        "rows": int(len(df)),
        "columns": [str(c) for c in df.columns],
        "missing_values": missing_values,
        "missing_total": int(sum(missing_values.values())),
        "exact_duplicate_rows": exact_dups,
        "duplicate_packet_ids": dup_packet_ids,
        "sentinel_minus_999": sentinels,
        "sentinel_total": int(sum(sentinels.values())),
    }


def _out_of_range_checks(label: str, df: pd.DataFrame, scope: str) -> list[dict[str, Any]]:
    checks: list[dict[str, Any]] = []

    def add_check(column: str, rule: str, mask: pd.Series) -> None:
        count = int(mask.sum())
        checks.append({
            "dataset": label,
            "scope": scope,
            "column": column,
            "rule": rule,
            "count": count,
        })

    if "thermal_value" in df.columns:
        s = df["thermal_value"]
        non_null = s.notna()
        add_check("thermal_value", "equals -999 sentinel", non_null & (s == -999))
        add_check("thermal_value", "negative (excluding -999)", non_null & (s < 0) & (s != -999))

    if "wind_speed" in df.columns:
        s = df["wind_speed"]
        non_null = s.notna()
        add_check("wind_speed", "equals -999 sentinel", non_null & (s == -999))
        add_check("wind_speed", "negative (excluding -999)", non_null & (s < 0) & (s != -999))

    if "wind_from_deg" in df.columns:
        s = df["wind_from_deg"]
        non_null = s.notna()
        add_check("wind_from_deg", "equals -999 sentinel", non_null & (s == -999))
        add_check(
            "wind_from_deg",
            "outside [0, 360] (excl. -999)",
            non_null & (s != -999) & ((s < 0) | (s > 360)),
        )

    if "temp_c" in df.columns:
        s = df["temp_c"]
        non_null = s.notna()
        add_check("temp_c", "equals -999 sentinel", non_null & (s == -999))

    if "humidity_pct" in df.columns:
        s = df["humidity_pct"]
        non_null = s.notna()
        add_check("humidity_pct", "equals -999 sentinel", non_null & (s == -999))
        add_check(
            "humidity_pct",
            "outside [0, 100] (excl. -999)",
            non_null & (s != -999) & ((s < 0) | (s > 100)),
        )

    if "fuel_density" in df.columns:
        s = df["fuel_density"]
        non_null = s.notna()
        add_check("fuel_density", "equals -999 sentinel", non_null & (s == -999))

    return checks


def get_sensor_analytics(
    scenario_id: str | None = None,
    source_id: str | None = None,
    cutoff_step: int | None = None,
) -> dict[str, Any]:
    _validate_filters(scenario_id=scenario_id, source_id=source_id, cutoff_step=cutoff_step)

    meta_df = _read_csv(DATA_RAW / "sensor_sources.csv").fillna("")
    meta_map = {
        str(row["source_id"]): {
            "source_id": str(row["source_id"]),
            "sensor_type": str(row["sensor_type"]),
            "thermal_units": str(row["thermal_units"]),
            "description": str(row["description"]),
        }
        for _, row in meta_df.iterrows()
    }

    thermal_df, scope = _load_packet_frame(
        dataset="thermal",
        scenario_id=scenario_id,
        source_id=source_id,
        cutoff_step=cutoff_step,
    )
    weather_df, _ = _load_packet_frame(
        dataset="weather",
        scenario_id=scenario_id,
        source_id=None,
        cutoff_step=cutoff_step,
    )

    ordered_sources = [source_id] if source_id else _valid_sources()
    sources_output: list[dict[str, Any]] = []

    for src in ordered_sources:
        group = (
            thermal_df[thermal_df["source_id"] == src]
            if not thermal_df.empty
            else pd.DataFrame()
        )
        raw_hint_dist = (
            _series_counts(group["quality_hint"]) if not group.empty else {}
        )
        missing_thermal = (
            int(group["thermal_value"].isna().sum()) if not group.empty else 0
        )
        sentinel_thermal = (
            int((group["thermal_value"] == -999).sum()) if not group.empty else 0
        )
        dup_ids = (
            int(group["packet_id"].duplicated().sum()) if not group.empty else 0
        )
        exact_dups = int(group.duplicated().sum()) if not group.empty else 0
        unit_dist = (
            _series_counts(group["thermal_unit"]) if not group.empty else {}
        )
        unique_cells = int(group["cell_id"].nunique()) if not group.empty else 0

        meta = meta_map.get(src, {
            "source_id": src,
            "sensor_type": "unknown",
            "thermal_units": "unknown",
            "description": "",
        })
        sources_output.append({
            **meta,
            "total_packets": int(len(group)),
            "unique_cells": unique_cells,
            "missing_thermal_values": missing_thermal,
            "sentinel_minus_999": sentinel_thermal,
            "duplicate_packet_ids": dup_ids,
            "exact_duplicate_rows": exact_dups,
            "thermal_unit_distribution": unit_dist,
            "quality_hint_summary": _summarize_quality_hints(raw_hint_dist),
            "arrival_delay_stats": _compute_delay_stats(group),
        })

    weather_missing = (
        {
            col: int(weather_df[col].isna().sum())
            for col in ["wind_speed", "wind_from_deg", "temp_c", "humidity_pct"]
            if col in weather_df.columns
        }
        if not weather_df.empty
        else {}
    )
    weather_summary = {
        "total_packets": int(len(weather_df)),
        "station_count": int(weather_df["station_id"].nunique()) if not weather_df.empty else 0,
        "exact_duplicate_rows": int(weather_df.duplicated().sum()) if not weather_df.empty else 0,
        "duplicate_packet_ids": int(weather_df["packet_id"].duplicated().sum()) if not weather_df.empty else 0,
        "missing_values": weather_missing,
        "speed_unit_distribution": (
            _series_counts(weather_df["speed_unit"]) if not weather_df.empty else {}
        ),
        "arrival_delay_stats": _compute_delay_stats(weather_df),
    }

    manifest = _load_json(REPORTS / "dataset_manifest.json") or {}
    grid_cells = int(manifest.get("grid", {}).get("cell_count", 4096))

    return {
        "dataset_scope": scope,
        "filter_rule": "available_step <= cutoff_step" if cutoff_step is not None else "unfiltered raw packets",
        "filters": {
            "scenario_id": scenario_id,
            "source_id": source_id,
            "cutoff_step": cutoff_step,
        },
        "grid_cell_count": grid_cells,
        "total_thermal_packets": int(len(thermal_df)),
        "total_unique_cells_observed": (
            int(thermal_df["cell_id"].nunique()) if not thermal_df.empty else 0
        ),
        "available_scenarios": _valid_scenarios(),
        "available_sources": _valid_sources(),
        "available_cutoffs": _valid_cutoffs(),
        "sources": sources_output,
        "weather_summary": weather_summary,
    }


def get_quality_analytics() -> dict[str, Any]:
    raw_thermal = _read_csv(DATA_RAW / "thermal_packets.csv")
    raw_weather = _read_csv(DATA_RAW / "weather_packets.csv")
    raw_terrain = _read_csv(RAW_CORE_DIR / "terrain.csv")
    proc_terrain = _read_csv(PROC_CORE_DIR / "terrain.csv")
    raw_ref_weather = _read_csv(RAW_CORE_DIR / "weather.csv")
    proc_ref_weather = _read_csv(PROC_CORE_DIR / "weather.csv")
    raw_hist = _read_csv(RAW_CORE_DIR / "historical_transitions.csv")
    proc_hist = _read_csv(PROC_CORE_DIR / "historical_transitions.csv")

    ckpt_clean_report = _load_json(REPORTS / "checkpoint_cleaning_report.json") or {}
    ckpt_integrity_report = _load_json(REPORTS / "checkpoint_validation.json") or {}
    inspection_report = _load_json(REPORTS / "dataset_inspection.json") or {}
    ref_validation_report = _load_json(REPORTS / "reference_validation_report.json") or {}

    datasets = [
        {
            "key": "thermal_packets",
            "label": "Thermal Packets",
            "note": "Raw stream; deduplicated per-cutoff slices exist under data/processed/checkpoints/",
            "raw": _dataset_file_stats(raw_thermal),
            "cleaned": None,
        },
        {
            "key": "weather_packets",
            "label": "Weather Packets",
            "note": "Raw stream; deduplicated per-cutoff slices exist under data/processed/checkpoints/",
            "raw": _dataset_file_stats(raw_weather),
            "cleaned": None,
        },
        {
            "key": "terrain",
            "label": "Terrain Reference",
            "note": "Core reference table cleaned via exact duplicate removal.",
            "raw": _dataset_file_stats(raw_terrain),
            "cleaned": _dataset_file_stats(proc_terrain),
        },
        {
            "key": "reference_weather",
            "label": "Weather Reference",
            "note": "Core reference weather table cleaned via exact duplicate removal.",
            "raw": _dataset_file_stats(raw_ref_weather),
            "cleaned": _dataset_file_stats(proc_ref_weather),
        },
        {
            "key": "historical_transitions",
            "label": "Historical Transitions",
            "note": "Historical synthetic transition table cleaned via exact duplicate removal.",
            "raw": _dataset_file_stats(raw_hist),
            "cleaned": _dataset_file_stats(proc_hist),
        },
        {
            "key": "checkpoints_aggregate",
            "label": "Checkpoints (30 files)",
            "note": "Aggregate pre-cleaning vs. post-cleaning totals from checkpoint_cleaning_report.json.",
            "raw": {
                "rows": int(ckpt_clean_report.get("total_rows_before", 0)),
                "exact_duplicate_rows": int(ckpt_clean_report.get("total_duplicates_removed", 0)),
                "missing_total": None,
                "sentinel_total": None,
                "missing_values": {},
                "sentinel_minus_999": {},
                "columns": [],
                "duplicate_packet_ids": None,
            },
            "cleaned": {
                "rows": int(ckpt_clean_report.get("total_rows_after", 0)),
                "exact_duplicate_rows": 0,
                "missing_total": None,
                "sentinel_total": None,
                "missing_values": {},
                "sentinel_minus_999": {},
                "columns": [],
                "duplicate_packet_ids": 0,
            },
        },
    ]

    invalid_checks = (
        _out_of_range_checks("thermal_packets", raw_thermal, "raw")
        + _out_of_range_checks("weather_packets", raw_weather, "raw")
        + _out_of_range_checks("terrain", raw_terrain, "raw")
        + _out_of_range_checks("terrain", proc_terrain, "cleaned")
    )

    ref_checks_list: list[dict[str, Any]] = []
    for ds_name, entry in ref_validation_report.items():
        for check_name, passed in entry.get("checks", {}).items():
            ref_checks_list.append({
                "name": f"{ds_name}: {check_name}",
                "passed": bool(passed),
                "details": f"rows={entry.get('rows', 0)}",
            })

    inspection_checks = inspection_report.get("checks", [])
    integrity_results = ckpt_integrity_report.get("results", [])

    validation_suites = [
        {
            "key": "dataset_inspection",
            "label": "Dataset Inspection",
            "source_report": "reports/dataset_inspection.json",
            "scope": "raw",
            "total": len(inspection_checks),
            "passed": int(inspection_report.get("summary", {}).get("checks_passed", 0)),
            "failed": int(inspection_report.get("summary", {}).get("checks_failed", 0)),
            "items": inspection_checks,
        },
        {
            "key": "checkpoint_integrity",
            "label": "Checkpoint File Integrity",
            "source_report": "reports/checkpoint_validation.json",
            "scope": "cleaned",
            "total": int(ckpt_integrity_report.get("files_checked", 0)),
            "passed": int(ckpt_integrity_report.get("passed", 0)),
            "failed": int(ckpt_integrity_report.get("failed", 0)),
            "items": [
                {
                    "name": Path(item.get("file", "")).name,
                    "passed": bool(item.get("passed", False)),
                    "details": f"{item.get('records', 0):,} rows · {item.get('duplicate_packet_ids', 0)} dup IDs"
                    + (f" · {'; '.join(item['errors'])}" if item.get("errors") else ""),
                }
                for item in integrity_results
            ],
        },
        {
            "key": "reference_validation",
            "label": "Core Reference Validation",
            "source_report": "reports/reference_validation_report.json",
            "scope": "cleaned",
            "total": len(ref_checks_list),
            "passed": sum(1 for c in ref_checks_list if c["passed"]),
            "failed": sum(1 for c in ref_checks_list if not c["passed"]),
            "items": ref_checks_list,
        },
    ]

    total_raw_missing = sum(
        d["raw"]["missing_total"] for d in datasets if d["raw"]["missing_total"] is not None
    )
    total_raw_dups = sum(d["raw"]["exact_duplicate_rows"] for d in datasets)
    total_checks_passed = sum(s["passed"] for s in validation_suites)
    total_checks_failed = sum(s["failed"] for s in validation_suites)

    return {
        "summary": {
            "raw_missing_total_csv": total_raw_missing,
            "raw_duplicates_total_including_checkpoints": total_raw_dups,
            "checkpoints_duplicates_removed": int(ckpt_clean_report.get("total_duplicates_removed", 0)),
            "reference_duplicates_removed": (
                int(len(raw_terrain) - len(proc_terrain))
                + int(len(raw_ref_weather) - len(proc_ref_weather))
                + int(len(raw_hist) - len(proc_hist))
            ),
            "sentinel_and_invalid_total_raw": sum(
                c["count"] for c in invalid_checks if c["scope"] == "raw"
            ),
            "validation_passed": total_checks_passed,
            "validation_failed": total_checks_failed,
            "validation_total": total_checks_passed + total_checks_failed,
        },
        "datasets": datasets,
        "invalid_checks": invalid_checks,
        "validation_suites": validation_suites,
    }


def get_availability_analytics(
    dataset: str = "thermal",
    scenario_id: str | None = None,
    source_id: str | None = None,
    cutoff_step: int | None = None,
) -> dict[str, Any]:
    _validate_filters(
        scenario_id=scenario_id,
        source_id=source_id if dataset == "thermal" else None,
        cutoff_step=cutoff_step,
        dataset=dataset,
    )
    effective_source = source_id if dataset == "thermal" else None

    df, scope = _load_packet_frame(
        dataset=dataset,
        scenario_id=scenario_id,
        source_id=effective_source,
        cutoff_step=cutoff_step,
    )

    # Compare against raw stream to compute delayed & future packets excluded at cutoff
    raw_df, _ = _load_packet_frame(
        dataset=dataset,
        scenario_id=scenario_id,
        source_id=effective_source,
        cutoff_step=None,
    )

    if cutoff_step is not None and not raw_df.empty:
        delayed_excluded = int(
            ((raw_df["event_step"] <= cutoff_step) & (raw_df["available_step"] > cutoff_step)).sum()
        )
        future_excluded = int((raw_df["event_step"] > cutoff_step).sum())
    else:
        delayed_excluded = 0
        future_excluded = 0

    delay_series = (
        (df["available_step"] - df["event_step"]).astype(int)
        if not df.empty
        else pd.Series(dtype=int)
    )
    delay_histogram = _int_step_counts(delay_series)

    # Build checkpoint availability series (pre-clean vs cleaned)
    engine_report = _load_json(REPORTS / "checkpoint_engine_report.json") or {}
    clean_report = _load_json(REPORTS / "checkpoint_cleaning_report.json") or {}

    clean_lookup: dict[str, dict[str, Any]] = {}
    for item in clean_report.get("files", []):
        name = Path(item.get("file", "")).name
        clean_lookup[name] = item

    checkpoint_series: list[dict[str, Any]] = []
    target_scenarios = [scenario_id] if scenario_id else _valid_scenarios()

    for entry in engine_report.get("checkpoints", []):
        scen = str(entry.get("scenario_id"))
        if scen not in target_scenarios:
            continue
        step = int(entry.get("cutoff_step"))
        filename = f"{scen}_step_{step:03d}_{dataset}.csv"
        clean_entry = clean_lookup.get(filename, {})
        section = entry.get(dataset, {})

        if effective_source and dataset == "thermal":
            ckpt_df = _read_csv(CHECKPOINT_DIR / scen / filename)
            ckpt_src_df = ckpt_df[ckpt_df["source_id"] == effective_source]
            cleaned_usable = int(len(ckpt_src_df))
            pre_clean_usable = int(
                section.get("source_distribution", {}).get(effective_source, 0)
            )
            dups_removed = max(0, pre_clean_usable - cleaned_usable)
            unique_cells = int(ckpt_src_df["cell_id"].nunique()) if not ckpt_src_df.empty else 0
            raw_scen_src = raw_df[raw_df["scenario_id"] == scen]
            delayed_ckpt = int(
                ((raw_scen_src["event_step"] <= step) & (raw_scen_src["available_step"] > step)).sum()
            )
        else:
            pre_clean_usable = int(section.get("usable_packets", 0))
            cleaned_usable = int(clean_entry.get("rows_after", pre_clean_usable))
            dups_removed = int(clean_entry.get("exact_duplicates_removed", 0))
            unique_cells = int(section.get("unique_cells_observed", 0)) if dataset == "thermal" else None
            delayed_ckpt = int(section.get("delayed_packets_excluded", 0))

        checkpoint_series.append({
            "scenario_id": scen,
            "cutoff_step": step,
            "cutoff_minute": int(entry.get("cutoff_minute", step * 10)),
            "pre_clean_usable_packets": pre_clean_usable,
            "cleaned_usable_packets": cleaned_usable,
            "duplicates_removed": dups_removed,
            "delayed_packets_excluded": delayed_ckpt,
            "unique_cells_observed": unique_cells,
        })

    return {
        "dataset": dataset,
        "dataset_scope": scope,
        "filter_rule": "available_step <= cutoff_step" if cutoff_step is not None else "unfiltered raw packets",
        "filters": {
            "scenario_id": scenario_id,
            "source_id": effective_source,
            "cutoff_step": cutoff_step,
        },
        "total_packets": int(len(df)),
        "raw_total_packets": int(len(raw_df)),
        "delayed_packets_excluded": delayed_excluded,
        "future_event_packets_excluded": future_excluded,
        "max_available_step": int(df["available_step"].max()) if not df.empty else None,
        "max_event_step": int(df["event_step"].max()) if not df.empty else None,
        "event_step_counts": _int_step_counts(df["event_step"]) if not df.empty else [],
        "available_step_counts": _int_step_counts(df["available_step"]) if not df.empty else [],
        "delay_stats": _compute_delay_stats(df),
        "delay_histogram": delay_histogram,
        "checkpoint_series": checkpoint_series,
    }
