# Offline Benchmark Evaluation Guide (Stage 7)

This guide explains how to validate and evaluate externally supplied synthetic benchmark prediction CSVs locally and offline inside **THE BLACKOUT**.

> **Note:** Stage 7 does **not** include a prediction model, does **not** generate cell-level fire predictions or containment recommendations, and ships with an intentionally empty `data/predictions/` folder so no benchmark results are fabricated.

---

## 1. Supplying an External Prediction File

1. Format your file according to [PREDICTION_INPUT_SCHEMA.md](PREDICTION_INPUT_SCHEMA.md) (long-format `.csv` with the 6 required columns).
2. Copy the file into:
   ```text
   C:\Users\Lenovo\Desktop\THE-BLACKOUT\data\predictions\<your_file>.csv
   ```
3. Open **Benchmark Evaluation** (`#evaluation`) in the dashboard and click **Refresh inputs**.

---

## 2. Validating & Running Evaluation (UI)

1. Choose your **Input CSV**, optional **Scenario** (`CAL01`, `BLIND01`, `BLIND02`), **Checkpoint** (`18`–`66`), **Target**, and **Threshold** (default `0.50`).
2. Click **Validate file** to run all 8 contract checks (`POST /api/evaluation/validate`) without saving a report.
3. Click **Run evaluation & save report** (`POST /api/evaluation/run`):
   - **If `CAL01`:** Matches records against `data/raw/calibration_truth.csv` on `(scenario_id, cutoff_step, cell_id, target, horizon_steps)`, computes **Brier score**, **Log loss**, **Precision**, **Recall**, **F1 score**, **Accuracy**, and **Confusion matrix**, reports class balance/imbalance notes, and writes a reproducible JSON report under `reports/evaluation/`.
   - **If `BLIND01` or `BLIND02`:** Runs structural validation, checkpoint consistency, and cell coverage only. Returns `metrics: null` — never computes truth-based scores.
   - **If invalid:** Returns HTTP `400` with explicit check errors; never fills missing rows or alters values.

---

## 3. API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/evaluation/status` | Input directory count, saved report count, contract rules. |
| `GET` | `/api/evaluation/inputs` | Lists `.csv` files currently in `data/predictions/` with SHA-256 hashes. |
| `POST` | `/api/evaluation/validate` | Validates a supplied file against the input contract (no report written). |
| `POST` | `/api/evaluation/run` | Validates, evaluates (`CAL01` only) or structurally validates (`BLIND01`/`BLIND02`), and saves JSON report under `reports/evaluation/`. |
| `GET` | `/api/evaluation/reports` | Lists saved evaluation report summaries. |
| `GET` | `/api/evaluation/reports/{report_id}` | Returns full JSON details of one saved report. |

Example PowerShell call:
```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/evaluation/status
```
