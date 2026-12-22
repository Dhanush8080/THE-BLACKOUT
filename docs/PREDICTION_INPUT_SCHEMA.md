# Prediction Input Schema Contract (Stage 7)

This document defines the strict input contract for externally supplied synthetic benchmark prediction files evaluated by **`backend/app/services/evaluation_service.py`**.

> **Important:** No prediction model is included in Stage 7. No sample prediction files are generated or placed inside `data/predictions/`. Existing wide-format engine output `engine/outputs/blind_predictions.csv` (`p_burning_now`, `p_affected_now`, `p_new_affected_30min`, `p_new_affected_60min`) is a separate format for `BLIND01`/`BLIND02` only and is **not** automatically converted or ingested.

---

## 1. File Location & Format

- **Directory:** `data/predictions/`
- **File type:** UTF-8 CSV (`.csv` only; bare filenames only — path traversal is rejected with HTTP `400`).
- **Immutability:** Supplied input files are opened read-only and never modified. Missing rows are never filled and invalid values are never silently repaired.

---

## 2. Required Columns (Long Format)

| Column | Type | Valid Values / Constraints |
| --- | --- | --- |
| `scenario_id` | string | Must exist in `data/raw/scenario_catalog.csv` (`CAL01`, `BLIND01`, `BLIND02`). |
| `cutoff_step` | integer | Must exist in `data/raw/checkpoints.csv` (`18`, `30`, `42`, `54`, `66`) and match a valid `(scenario_id, cutoff_step)` pair. |
| `cell_id` | string | Must match one of the `4,096` grid cells in `terrain.csv` (`C0000`–`C4095`). |
| `target` | string | One of `burning_now`, `affected_now`, `new_affected_3`, `new_affected_6`. |
| `horizon_steps` | integer | Must match the required horizon for `target` (see table below). |
| `predicted_value` | float | Finite numeric probability strictly within `[0.0, 1.0]`. Rejects strings, `NaN`, `Inf`, `-999`, `< 0`, `> 1`. |

---

## 3. Valid Target & Horizon Combinations

| `target` | Required `horizon_steps` | Meaning |
| --- | ---: | --- |
| `burning_now` | `0` | Probability cell is actively burning at `cutoff_step`. |
| `affected_now` | `0` | Probability cell is affected (burning or burnt) at `cutoff_step`. |
| `new_affected_3` | `3` | Probability cell becomes newly affected within `+3` steps (`+30 min`). |
| `new_affected_6` | `6` | Probability cell becomes newly affected within `+6` steps (`+60 min`). |

---

## 4. Uniqueness & Coverage Rules

- **Primary key:** `(scenario_id, cutoff_step, cell_id, target, horizon_steps)` — duplicate keys fail validation and reject evaluation with HTTP `400`.
- **Expected coverage:** Each `(scenario_id, cutoff_step, target)` group expects `4,096` unique `cell_id` records (`C0000`–`C4095`).
- **Missing records:** Files with valid structure but fewer than `4,096` cells per group receive `validation_status = "passed_with_missing"`. Exact missing counts are reported explicitly and **never** imputed.

---

## 5. Evaluation Rules by Scenario Split

| Scenario | Allowed Mode | Truth File |
| --- | --- | --- |
| `CAL01` | `calibration_evaluation` | `data/raw/calibration_truth.csv` (truth-based metrics & confusion matrix computed). |
| `BLIND01` | `structural_validation_only` | **Withheld** — structure, consistency, bounds, and coverage only; metrics are `null`. |
| `BLIND02` | `structural_validation_only` | **Withheld** — structure, consistency, bounds, and coverage only; metrics are `null`. |
