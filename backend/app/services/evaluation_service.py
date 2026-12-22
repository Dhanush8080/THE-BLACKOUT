"""Offline benchmark evaluation framework for externally supplied prediction files.

This service does NOT contain any prediction model and does NOT generate or
fabricate predictions. It strictly validates externally supplied long-format
CSV prediction files against the documented input contract, performs
truth-based scoring for CAL01 ONLY using ``data/raw/calibration_truth.csv``,
and performs structural validation ONLY for blind scenarios (BLIND01, BLIND02).
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from app.config import DATA_PREDICTIONS, DATA_PROCESSED, DATA_RAW, EVALUATION_REPORTS

REQUIRED_COLUMNS: tuple[str, ...] = (
    "scenario_id",
    "cutoff_step",
    "cell_id",
    "target",
    "horizon_steps",
    "predicted_value",
)

KEY_COLUMNS: tuple[str, ...] = (
    "scenario_id",
    "cutoff_step",
    "cell_id",
    "target",
    "horizon_steps",
)

TARGET_HORIZONS: dict[str, int] = {
    "burning_now": 0,
    "affected_now": 0,
    "new_affected_3": 3,
    "new_affected_6": 6,
}

CALIBRATION_SCENARIO = "CAL01"
BLIND_SCENARIOS: frozenset[str] = frozenset({"BLIND01", "BLIND02"})
SAFE_REPORT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
MAX_ERROR_EXAMPLES = 8


def _safe_prediction_path(filename: str) -> Path:
    if not filename or not isinstance(filename, str):
        raise ValueError("A prediction CSV filename is required.")
    if Path(filename).name != filename or "/" in filename or "\\" in filename:
        raise ValueError(
            "Invalid filename. Provide a bare filename located inside data/predictions/."
        )
    if not filename.lower().endswith(".csv"):
        raise ValueError(
            f"Unsupported file extension for '{filename}'. Only .csv prediction files are accepted."
        )
    base = DATA_PREDICTIONS.resolve()
    path = (base / filename).resolve()
    if base not in path.parents:
        raise ValueError("Invalid filename path outside data/predictions/.")
    if not path.is_file():
        raise FileNotFoundError(
            f"Prediction input file '{filename}' was not found in data/predictions/."
        )
    return path


def _load_reference_sets() -> tuple[dict[str, str], set[tuple[str, int]], set[int], set[str]]:
    catalog = pd.read_csv(DATA_RAW / "scenario_catalog.csv")
    scenarios = {
        str(row["scenario_id"]): str(row["split"])
        for _, row in catalog.iterrows()
    }

    checkpoints_df = pd.read_csv(DATA_RAW / "checkpoints.csv")
    valid_pairs = {
        (str(row["scenario_id"]), int(row["cutoff_step"]))
        for _, row in checkpoints_df.iterrows()
    }
    valid_steps = {int(v) for v in checkpoints_df["cutoff_step"].tolist()}

    terrain_path = DATA_PROCESSED / "core_reference" / "terrain.csv"
    if not terrain_path.is_file():
        terrain_path = DATA_RAW / "core_reference" / "terrain.csv"
    terrain_df = pd.read_csv(terrain_path, usecols=["cell_id"]).drop_duplicates()
    valid_cells = {str(v) for v in terrain_df["cell_id"].tolist()}

    return scenarios, valid_pairs, valid_steps, valid_cells


def _load_calibration_truth() -> pd.DataFrame:
    truth_path = DATA_RAW / "calibration_truth.csv"
    if not truth_path.is_file():
        raise FileNotFoundError("CAL01 calibration_truth.csv not found in data/raw/.")
    df = pd.read_csv(truth_path)
    df["scenario_id"] = df["scenario_id"].astype(str)
    df["cutoff_step"] = df["cutoff_step"].astype(int)
    df["cell_id"] = df["cell_id"].astype(str)
    return df


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest().upper()


def _examples(series: pd.Series) -> list[str]:
    return [str(v) for v in series.dropna().astype(str).head(MAX_ERROR_EXAMPLES).tolist()]


def _read_prediction_csv(path: Path) -> pd.DataFrame:
    try:
        return pd.read_csv(path)
    except pd.errors.EmptyDataError as error:
        raise ValueError(f"Prediction file '{path.name}' is empty.") from error
    except pd.errors.ParserError as error:
        raise ValueError(f"Prediction file '{path.name}' could not be parsed as CSV: {error}") from error


def _validate_filter_values(
    scenario_id: str | None,
    cutoff_step: int | None,
    target: str | None,
) -> None:
    scenarios, valid_pairs, valid_steps, _ = _load_reference_sets()
    if scenario_id is not None and scenario_id not in scenarios:
        raise ValueError(
            f"Unknown scenario_id '{scenario_id}'. Valid values: {sorted(scenarios.keys())}."
        )
    if cutoff_step is not None and cutoff_step not in valid_steps:
        raise ValueError(
            f"Unknown cutoff_step '{cutoff_step}'. Valid values: {sorted(valid_steps)}."
        )
    if scenario_id is not None and cutoff_step is not None:
        if (scenario_id, cutoff_step) not in valid_pairs:
            raise ValueError(
                f"Inconsistent scenario/checkpoint combination: ({scenario_id}, {cutoff_step})."
            )
    if target is not None and target not in TARGET_HORIZONS:
        raise ValueError(
            f"Unknown target '{target}'. Valid values: {list(TARGET_HORIZONS.keys())}."
        )


def _compute_validation_details(
    df: pd.DataFrame,
    scenario_filter: str | None = None,
    cutoff_filter: int | None = None,
    target_filter: str | None = None,
) -> dict[str, Any]:
    """Validate prediction DataFrame against the strict Stage 7 input contract."""
    scenarios, valid_pairs, valid_steps, valid_cells = _load_reference_sets()
    missing_cols = [col for col in REQUIRED_COLUMNS if col not in df.columns]

    if missing_cols:
        return {
            "validation_status": "failed",
            "valid_for_evaluation": False,
            "row_count": int(len(df)),
            "valid_rows": 0,
            "invalid_records": int(len(df)),
            "duplicate_keys": 0,
            "missing_records": 0,
            "expected_records": 0,
            "missing_columns": missing_cols,
            "checks": [
                {
                    "name": "Required columns present",
                    "passed": False,
                    "count": len(missing_cols),
                    "details": f"Missing required columns: {missing_cols}",
                    "examples": missing_cols,
                }
            ],
            "group_coverage": [],
            "errors": [f"Missing required columns: {', '.join(missing_cols)}"],
            "clean_frame": pd.DataFrame(columns=list(REQUIRED_COLUMNS)),
        }

    work = df.copy()
    raw_len = len(work)
    if raw_len == 0:
        return {
            "validation_status": "failed",
            "valid_for_evaluation": False,
            "row_count": 0,
            "valid_rows": 0,
            "invalid_records": 0,
            "duplicate_keys": 0,
            "missing_records": 0,
            "expected_records": 0,
            "missing_columns": [],
            "checks": [
                {
                    "name": "Non-empty prediction file",
                    "passed": False,
                    "count": 0,
                    "details": "Prediction CSV contains headers but zero data rows.",
                    "examples": [],
                }
            ],
            "group_coverage": [],
            "errors": ["Prediction file contains zero records."],
            "clean_frame": pd.DataFrame(columns=list(REQUIRED_COLUMNS)),
        }

    # Normalize only type views for checking — never modify the source file on disk
    scen_s = work["scenario_id"].astype(str).str.strip()
    cell_s = work["cell_id"].astype(str).str.strip()
    target_s = work["target"].astype(str).str.strip()
    step_num = pd.to_numeric(work["cutoff_step"], errors="coerce")
    horizon_num = pd.to_numeric(work["horizon_steps"], errors="coerce")
    pred_num = pd.to_numeric(work["predicted_value"], errors="coerce")

    bad_scen = work["scenario_id"].isna() | ~scen_s.isin(scenarios.keys())
    step_is_int = step_num.notna() & np.isfinite(step_num) & (step_num == np.floor(step_num))
    bad_step = ~step_is_int | ~step_num.fillna(-1).astype(int).isin(valid_steps)
    bad_pair = pd.Series(
        [
            True
            if (bool(bs) or bool(bst))
            else (s, int(st)) not in valid_pairs
            for bs, bst, s, st in zip(bad_scen, bad_step, scen_s, step_num.fillna(-1))
        ],
        index=work.index,
    )
    bad_cell = work["cell_id"].isna() | ~cell_s.isin(valid_cells)
    bad_target = work["target"].isna() | ~target_s.isin(TARGET_HORIZONS.keys())
    horizon_is_int = horizon_num.notna() & np.isfinite(horizon_num) & (horizon_num == np.floor(horizon_num))
    bad_horizon = pd.Series(
        [
            True
            if (bool(bt) or not bool(hi))
            else int(h) != TARGET_HORIZONS[t]
            for bt, hi, t, h in zip(bad_target, horizon_is_int, target_s, horizon_num.fillna(-1))
        ],
        index=work.index,
    )
    bad_prob_numeric = pred_num.isna() | ~np.isfinite(pred_num)
    bad_prob_range = (~bad_prob_numeric) & ((pred_num < 0.0) | (pred_num > 1.0))
    bad_prob = bad_prob_numeric | bad_prob_range

    work["_scen"] = scen_s
    work["_cell"] = cell_s
    work["_target"] = target_s
    work["_step"] = step_num
    work["_horizon"] = horizon_num
    work["_pred"] = pred_num

    dup_mask = work.duplicated(
        subset=["_scen", "_step", "_cell", "_target", "_horizon"],
        keep=False,
    )
    dup_extra_count = int(
        work.duplicated(subset=["_scen", "_step", "_cell", "_target", "_horizon"], keep="first").sum()
    )

    # Apply optional scope filters AFTER global validation for exact error counts
    if scenario_filter is not None:
        scope_mask = work["_scen"] == scenario_filter
    else:
        scope_mask = pd.Series(True, index=work.index)
    if cutoff_filter is not None:
        scope_mask &= work["_step"] == cutoff_filter
    if target_filter is not None:
        scope_mask &= work["_target"] == target_filter

    invalid_row_mask = (
        bad_scen | bad_step | bad_pair | bad_cell | bad_target | bad_horizon | bad_prob
    )
    scoped_invalid = int((invalid_row_mask & scope_mask).sum())
    scoped_dup_extra = int(
        work[scope_mask]
        .duplicated(subset=["_scen", "_step", "_cell", "_target", "_horizon"], keep="first")
        .sum()
    )
    valid_scoped_mask = scope_mask & ~invalid_row_mask & ~work.duplicated(
        subset=["_scen", "_step", "_cell", "_target", "_horizon"], keep="first"
    )
    clean_scoped = work.loc[
        valid_scoped_mask, ["_scen", "_step", "_cell", "_target", "_horizon", "_pred"]
    ].copy()
    clean_scoped.columns = list(REQUIRED_COLUMNS)
    if not clean_scoped.empty:
        clean_scoped["cutoff_step"] = clean_scoped["cutoff_step"].astype(int)
        clean_scoped["horizon_steps"] = clean_scoped["horizon_steps"].astype(int)
        clean_scoped["predicted_value"] = clean_scoped["predicted_value"].astype(float)

    # Compute expected records & per-group coverage relative to the 4,096-cell grid
    expected_scenarios = (
        [scenario_filter]
        if scenario_filter
        else sorted({str(s) for s in clean_scoped["scenario_id"].unique()})
        or sorted({str(s) for s in scen_s[scen_s.isin(scenarios.keys())].unique()})
    )
    expected_cutoffs = (
        [cutoff_filter]
        if cutoff_filter is not None
        else sorted({int(c) for c in clean_scoped["cutoff_step"].unique()})
    )
    expected_targets = (
        [target_filter]
        if target_filter
        else sorted({str(t) for t in clean_scoped["target"].unique()})
    )

    cell_count = len(valid_cells)
    group_coverage: list[dict[str, Any]] = []
    total_expected = 0
    total_missing = 0

    for scn in expected_scenarios:
        for cut in expected_cutoffs:
            if (scn, cut) not in valid_pairs:
                continue
            for tgt in expected_targets:
                hrz = TARGET_HORIZONS[tgt]
                sub = clean_scoped[
                    (clean_scoped["scenario_id"] == scn)
                    & (clean_scoped["cutoff_step"] == cut)
                    & (clean_scoped["target"] == tgt)
                    & (clean_scoped["horizon_steps"] == hrz)
                ]
                present = int(sub["cell_id"].nunique())
                missing = max(0, cell_count - present)
                total_expected += cell_count
                total_missing += missing
                group_coverage.append({
                    "scenario_id": scn,
                    "split": scenarios.get(scn, "unknown"),
                    "cutoff_step": cut,
                    "target": tgt,
                    "horizon_steps": hrz,
                    "expected_records": cell_count,
                    "valid_records": present,
                    "missing_records": missing,
                    "coverage_pct": round((present / cell_count) * 100.0, 2) if cell_count else 0.0,
                })

    checks = [
        {
            "name": "Required columns present",
            "passed": True,
            "count": len(REQUIRED_COLUMNS),
            "details": "All 6 required columns present.",
            "examples": [],
        },
        {
            "name": "Valid scenario_id values",
            "passed": int(bad_scen.sum()) == 0,
            "count": int(bad_scen.sum()),
            "details": f"Allowed: {sorted(scenarios.keys())}",
            "examples": _examples(work.loc[bad_scen, "scenario_id"]),
        },
        {
            "name": "Valid cutoff_step values",
            "passed": int(bad_step.sum()) == 0,
            "count": int(bad_step.sum()),
            "details": f"Allowed: {sorted(valid_steps)}",
            "examples": _examples(work.loc[bad_step, "cutoff_step"]),
        },
        {
            "name": "Scenario and checkpoint consistency",
            "passed": int(bad_pair.sum()) == 0,
            "count": int(bad_pair.sum()),
            "details": "Every (scenario_id, cutoff_step) must exist in checkpoints.csv.",
            "examples": [
                f"({r['scenario_id']}, {r['cutoff_step']})"
                for _, r in work.loc[bad_pair, ["scenario_id", "cutoff_step"]]
                .head(MAX_ERROR_EXAMPLES)
                .iterrows()
            ],
        },
        {
            "name": "Valid cell_id values",
            "passed": int(bad_cell.sum()) == 0,
            "count": int(bad_cell.sum()),
            "details": f"Must match one of {cell_count:,} benchmark grid cells (C0000–C4095).",
            "examples": _examples(work.loc[bad_cell, "cell_id"]),
        },
        {
            "name": "Valid target & horizon_steps combinations",
            "passed": int((bad_target | bad_horizon).sum()) == 0,
            "count": int((bad_target | bad_horizon).sum()),
            "details": f"Allowed pairs: {TARGET_HORIZONS}",
            "examples": [
                f"{r['target']}@{r['horizon_steps']}"
                for _, r in work.loc[bad_target | bad_horizon, ["target", "horizon_steps"]]
                .head(MAX_ERROR_EXAMPLES)
                .iterrows()
            ],
        },
        {
            "name": "Numeric probability values in [0, 1]",
            "passed": int(bad_prob.sum()) == 0,
            "count": int(bad_prob.sum()),
            "details": f"Non-numeric/NaN/Inf: {int(bad_prob_numeric.sum())}; outside [0,1]: {int(bad_prob_range.sum())}",
            "examples": _examples(work.loc[bad_prob, "predicted_value"]),
        },
        {
            "name": "No duplicate prediction keys",
            "passed": dup_extra_count == 0,
            "count": dup_extra_count,
            "details": f"Unique key: {list(KEY_COLUMNS)}",
            "examples": [
                f"{r['_scen']}|{r['_step']}|{r['_cell']}|{r['_target']}"
                for _, r in work.loc[dup_mask, ["_scen", "_step", "_cell", "_target"]]
                .head(MAX_ERROR_EXAMPLES)
                .iterrows()
            ],
        },
    ]

    errors = [
        f"{c['name']}: {c['count']} issue(s) ({c['details']})"
        for c in checks
        if not c["passed"]
    ]
    structural_ok = len(errors) == 0
    if not structural_ok:
        status = "failed"
    elif len(clean_scoped) == 0:
        status = "empty_group"
    elif total_missing > 0:
        status = "passed_with_missing"
    else:
        status = "passed"

    return {
        "validation_status": status,
        "valid_for_evaluation": structural_ok and len(clean_scoped) > 0,
        "row_count": int(raw_len),
        "scoped_row_count": int(scope_mask.sum()),
        "valid_rows": int(len(clean_scoped)),
        "invalid_records": int(scoped_invalid) if (scenario_filter or cutoff_filter is not None or target_filter) else int(invalid_row_mask.sum()),
        "duplicate_keys": int(scoped_dup_extra) if (scenario_filter or cutoff_filter is not None or target_filter) else dup_extra_count,
        "missing_records": int(total_missing),
        "expected_records": int(total_expected),
        "missing_columns": [],
        "checks": checks,
        "group_coverage": group_coverage,
        "errors": errors,
        "clean_frame": clean_scoped,
    }


def _compute_binary_metrics(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    threshold: float = 0.5,
) -> tuple[dict[str, Any] | None, dict[str, Any], str | None]:
    n = int(len(y_true))
    if n == 0:
        return None, {"total": 0, "positives": 0, "negatives": 0, "positive_rate": None}, (
            "No matched records available for metric calculation."
        )

    y_true_i = y_true.astype(int)
    y_pred_i = (y_prob >= threshold).astype(int)
    positives = int((y_true_i == 1).sum())
    negatives = int((y_true_i == 0).sum())
    pos_rate = positives / n
    pred_pos_rate = float((y_pred_i == 1).mean())

    tp = int(((y_true_i == 1) & (y_pred_i == 1)).sum())
    tn = int(((y_true_i == 0) & (y_pred_i == 0)).sum())
    fp = int(((y_true_i == 0) & (y_pred_i == 1)).sum())
    fn = int(((y_true_i == 1) & (y_pred_i == 0)).sum())

    brier = float(np.mean((y_prob - y_true_i) ** 2))
    eps = 1e-15
    p_clip = np.clip(y_prob, eps, 1.0 - eps)
    logloss = float(-np.mean(y_true_i * np.log(p_clip) + (1 - y_true_i) * np.log(1.0 - p_clip)))

    accuracy = float((tp + tn) / n)
    precision = float(tp / (tp + fp)) if (tp + fp) > 0 else None
    recall = float(tp / (tp + fn)) if (tp + fn) > 0 else None
    f1 = (
        float((2 * precision * recall) / (precision + recall))
        if (precision is not None and recall is not None and (precision + recall) > 0)
        else None
    )

    notes: list[str] = []
    if positives == 0 or negatives == 0:
        notes.append("Single-class evaluation group; threshold metrics may be undefined.")
    elif pos_rate < 0.1 or pos_rate > 0.9:
        notes.append(
            f"Imbalanced class distribution (positive rate {pos_rate * 100:.2f}%); "
            "review precision, recall, F1, and Brier alongside accuracy."
        )
    if precision is None:
        notes.append("Precision undefined (0 predicted positives at threshold).")
    if recall is None:
        notes.append("Recall undefined (0 actual positives in matched records).")

    metrics = {
        "threshold": round(float(threshold), 4),
        "brier_score": round(brier, 6),
        "log_loss": round(logloss, 6),
        "precision": round(precision, 6) if precision is not None else None,
        "recall": round(recall, 6) if recall is not None else None,
        "f1_score": round(f1, 6) if f1 is not None else None,
        "accuracy": round(accuracy, 6),
        "predicted_positive_rate": round(pred_pos_rate, 6),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
    }
    class_balance = {
        "total": n,
        "positives": positives,
        "negatives": negatives,
        "positive_rate": round(pos_rate, 6),
    }
    return metrics, class_balance, (" ".join(notes) if notes else None)


def get_evaluation_status() -> dict[str, Any]:
    DATA_PREDICTIONS.mkdir(parents=True, exist_ok=True)
    input_files = sorted(DATA_PREDICTIONS.glob("*.csv"))
    reports = list_evaluation_reports()
    scenarios, valid_pairs, valid_steps, valid_cells = _load_reference_sets()

    return {
        "status": "ready_for_input" if not input_files else "inputs_detected",
        "no_model_included": True,
        "predictions_dir": str(DATA_PREDICTIONS.relative_to(DATA_PREDICTIONS.parents[1])),
        "reports_dir": "reports/evaluation",
        "input_file_count": len(input_files),
        "report_count": len(reports),
        "calibration_scenario": CALIBRATION_SCENARIO,
        "blind_scenarios": sorted(BLIND_SCENARIOS),
        "valid_scenarios": sorted(scenarios.keys()),
        "valid_cutoffs": sorted(valid_steps),
        "valid_pairs": [{"scenario_id": s, "cutoff_step": c} for s, c in sorted(valid_pairs)],
        "grid_cell_count": len(valid_cells),
        "required_columns": list(REQUIRED_COLUMNS),
        "target_horizons": TARGET_HORIZONS,
        "probability_range": [0.0, 1.0],
    }


def list_prediction_inputs() -> dict[str, Any]:
    DATA_PREDICTIONS.mkdir(parents=True, exist_ok=True)
    files: list[dict[str, Any]] = []
    for path in sorted(DATA_PREDICTIONS.glob("*.csv")):
        stat = path.stat()
        files.append({
            "filename": path.name,
            "size_bytes": int(stat.st_size),
            "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            "sha256": _sha256_file(path),
        })
    return {
        "predictions_dir": "data/predictions",
        "file_count": len(files),
        "files": files,
    }


def validate_prediction_file(
    filename: str,
    scenario_id: str | None = None,
    cutoff_step: int | None = None,
    target: str | None = None,
) -> dict[str, Any]:
    _validate_filter_values(scenario_id, cutoff_step, target)
    path = _safe_prediction_path(filename)
    df = _read_prediction_csv(path)
    details = _compute_validation_details(df, scenario_id, cutoff_step, target)
    details.pop("clean_frame", None)
    return {
        "filename": path.name,
        "sha256": _sha256_file(path),
        "filters": {
            "scenario_id": scenario_id,
            "cutoff_step": cutoff_step,
            "target": target,
        },
        **details,
    }


def run_evaluation(
    filename: str,
    scenario_id: str | None = None,
    cutoff_step: int | None = None,
    target: str | None = None,
    threshold: float = 0.5,
) -> dict[str, Any]:
    if not (0.0 <= threshold <= 1.0):
        raise ValueError("Parameter 'threshold' must be between 0.0 and 1.0.")

    _validate_filter_values(scenario_id, cutoff_step, target)
    path = _safe_prediction_path(filename)
    file_hash = _sha256_file(path)
    df = _read_prediction_csv(path)
    val = _compute_validation_details(df, scenario_id, cutoff_step, target)
    clean_df: pd.DataFrame = val.pop("clean_frame")

    # Reject structurally invalid files clearly — never modify or fill values
    if val["validation_status"] == "failed":
        raise ValueError(
            "Prediction file failed contract validation and cannot be evaluated: "
            + "; ".join(val["errors"])
        )

    horizon_value = TARGET_HORIZONS[target] if target is not None else None
    is_blind = scenario_id in BLIND_SCENARIOS
    is_mixed_blind = scenario_id is None and any(
        s in BLIND_SCENARIOS for s in clean_df["scenario_id"].unique()
    )

    truth_df = _load_calibration_truth()
    group_summaries: list[dict[str, Any]] = []
    matched_true_parts: list[np.ndarray] = []
    matched_pred_parts: list[np.ndarray] = []
    unmatched_records = 0

    if not clean_df.empty:
        for (scn, cut, tgt, hrz), grp in clean_df.groupby(
            ["scenario_id", "cutoff_step", "target", "horizon_steps"], sort=True
        ):
            scn_str = str(scn)
            cut_int = int(cut)
            tgt_str = str(tgt)
            hrz_int = int(hrz)
            expected = 4096
            valid_n = int(len(grp))
            missing_n = max(0, expected - grp["cell_id"].nunique())

            if scn_str == CALIBRATION_SCENARIO:
                t_sub = truth_df[
                    (truth_df["scenario_id"] == scn_str)
                    & (truth_df["cutoff_step"] == cut_int)
                ][["cell_id", tgt_str]].rename(columns={tgt_str: "_y_true"})
                merged = grp.merge(t_sub, on="cell_id", how="left")
                has_label = merged["_y_true"].notna()
                matched_n = int(has_label.sum())
                unmatched_n = valid_n - matched_n
                unmatched_records += unmatched_n
                y_true = merged.loc[has_label, "_y_true"].to_numpy(dtype=float)
                y_prob = merged.loc[has_label, "predicted_value"].to_numpy(dtype=float)
                g_metrics, g_bal, g_note = _compute_binary_metrics(y_true, y_prob, threshold)
                matched_true_parts.append(y_true)
                matched_pred_parts.append(y_prob)
                group_summaries.append({
                    "scenario_id": scn_str,
                    "cutoff_step": cut_int,
                    "target": tgt_str,
                    "horizon_steps": hrz_int,
                    "evaluation_mode": "calibration_evaluation",
                    "expected_records": expected,
                    "valid_matched_records": matched_n,
                    "missing_records": missing_n,
                    "unmatched_records": unmatched_n,
                    "metrics": g_metrics,
                    "class_balance": g_bal,
                    "imbalance_note": g_note,
                })
            else:
                # Strictly forbid truth-based metrics on BLIND01 / BLIND02
                group_summaries.append({
                    "scenario_id": scn_str,
                    "cutoff_step": cut_int,
                    "target": tgt_str,
                    "horizon_steps": hrz_int,
                    "evaluation_mode": "structural_validation_only",
                    "expected_records": expected,
                    "valid_matched_records": 0,
                    "missing_records": missing_n,
                    "unmatched_records": 0,
                    "metrics": None,
                    "class_balance": None,
                    "imbalance_note": (
                        "Truth-based evaluation is disabled for blind scenarios. "
                        "Structural validation completed only."
                    ),
                })

    if is_blind:
        eval_mode = "structural_validation_only"
        overall_metrics = None
        class_balance = None
        imbalance_note = (
            f"Scenario {scenario_id} is a blind evaluation scenario. Structural validation, "
            "checkpoint consistency, and cell coverage were checked; truth-based metrics "
            "are intentionally withheld."
        )
        valid_matched_total = 0
    elif matched_true_parts and sum(len(p) for p in matched_true_parts) > 0:
        all_true = np.concatenate(matched_true_parts)
        all_pred = np.concatenate(matched_pred_parts)
        overall_metrics, class_balance, imbalance_note = _compute_binary_metrics(
            all_true, all_pred, threshold
        )
        eval_mode = "mixed_calibration_and_blind" if is_mixed_blind else "calibration_evaluation"
        valid_matched_total = int(len(all_true))
        if is_mixed_blind:
            blind_note = (
                "Overall metrics aggregate CAL01 matched records only; BLIND01/BLIND02 "
                "rows received structural validation only."
            )
            imbalance_note = f"{blind_note} {imbalance_note}" if imbalance_note else blind_note
    elif clean_df.empty:
        eval_mode = "empty_group"
        overall_metrics = None
        class_balance = {"total": 0, "positives": 0, "negatives": 0, "positive_rate": None}
        imbalance_note = "No records matched the selected scenario, checkpoint, and target filters."
        valid_matched_total = 0
    else:
        eval_mode = "structural_validation_only"
        overall_metrics = None
        class_balance = None
        imbalance_note = "Only blind scenario records were present; truth-based scoring is disabled."
        valid_matched_total = 0

    now = datetime.now(timezone.utc)
    id_seed = f"{now.isoformat()}|{path.name}|{file_hash}|{scenario_id}|{cutoff_step}|{target}|{threshold}"
    short_hash = hashlib.sha256(id_seed.encode("utf-8")).hexdigest()[:8].upper()
    report_id = f"eval_{now.strftime('%Y%m%dT%H%M%SZ')}_{short_hash}"

    report = {
        "report_id": report_id,
        "created_at": now.isoformat(),
        "input_filename": path.name,
        "input_sha256": file_hash,
        "scenario": scenario_id or "ALL",
        "checkpoint": cutoff_step,
        "target": target or "ALL",
        "horizon_steps": horizon_value,
        "threshold": round(float(threshold), 4),
        "evaluation_mode": eval_mode,
        "validation_status": val["validation_status"],
        "total_expected_records": val["expected_records"],
        "valid_matched_records": valid_matched_total,
        "valid_structural_records": val["valid_rows"],
        "missing_records": val["missing_records"],
        "invalid_records": val["invalid_records"],
        "duplicate_keys": val["duplicate_keys"],
        "unmatched_records": unmatched_records,
        "metrics": overall_metrics,
        "class_balance": class_balance,
        "imbalance_note": imbalance_note,
        "validation_checks": val["checks"],
        "group_coverage": val["group_coverage"],
        "group_summaries": group_summaries,
        "no_model_included": True,
    }

    EVALUATION_REPORTS.mkdir(parents=True, exist_ok=True)
    report_path = EVALUATION_REPORTS / f"{report_id}.json"
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)

    return report


def list_evaluation_reports() -> list[dict[str, Any]]:
    if not EVALUATION_REPORTS.is_dir():
        return []
    summaries: list[dict[str, Any]] = []
    for path in sorted(EVALUATION_REPORTS.glob("*.json"), reverse=True):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        summaries.append({
            "report_id": data.get("report_id", path.stem),
            "created_at": data.get("created_at"),
            "input_filename": data.get("input_filename"),
            "scenario": data.get("scenario"),
            "checkpoint": data.get("checkpoint"),
            "target": data.get("target"),
            "horizon_steps": data.get("horizon_steps"),
            "evaluation_mode": data.get("evaluation_mode"),
            "validation_status": data.get("validation_status"),
            "total_expected_records": data.get("total_expected_records", 0),
            "valid_matched_records": data.get("valid_matched_records", 0),
            "missing_records": data.get("missing_records", 0),
            "invalid_records": data.get("invalid_records", 0),
            "brier_score": (data.get("metrics") or {}).get("brier_score"),
            "f1_score": (data.get("metrics") or {}).get("f1_score"),
        })
    return summaries


def get_evaluation_report(report_id: str) -> dict[str, Any]:
    if not SAFE_REPORT_ID_RE.match(report_id):
        raise ValueError(f"Invalid report_id format: '{report_id}'.")
    base = EVALUATION_REPORTS.resolve()
    path = (base / f"{report_id}.json").resolve()
    if base not in path.parents or not path.is_file():
        raise FileNotFoundError(f"Evaluation report '{report_id}' not found.")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ValueError(f"Corrupt evaluation report '{report_id}': {error.msg}") from error
