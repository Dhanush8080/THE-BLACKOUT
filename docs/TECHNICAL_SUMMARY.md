# Technical Summary — THE BLACKOUT

## 1. Problem Statement
Multi-source benchmark telemetry under partial observability exhibits delayed arrivals (`available_step > event_step`), exact duplicate rows and packet IDs, mixed measurement units (`fraction` vs. `pct`, `m/s` vs. `km/h`), missing values, `-999` sentinel placeholders, and out-of-range readings. Without strict provenance separation and causal cutoff enforcement, inspecting or benchmarking downstream systems becomes error-prone and non-reproducible.

## 2. Solution & Scope
**THE BLACKOUT — Synthetic Benchmark Console** is an offline-first, read-only inspection, quality-auditing, and demonstration workspace built exclusively on supplied synthetic benchmark CSVs and JSON validation reports.

- **In scope:** Dataset readiness, sensor source comparison, raw vs. cleaned quality auditing, calibration/blind scenario exploration, causal packet availability analysis (`available_step <= cutoff_step`), schema inventory, guided Demo Mode, and automated verification.
- **Out of scope:** Real-world wildfire spread prediction, live sensor ingestion, and operational dispatch or containment recommendations.

## 3. Data Flow Architecture

```mermaid
flowchart TD
  RAW["Raw CSVs (data/raw/, SHA-256 locked)"] --> PIPE["Offline Pipeline Scripts (backend/*.py)"]
  PIPE --> PROC["Cleaned CSVs (data/processed/)"]
  PIPE --> REP["JSON Reports (reports/*.json)"]
  RAW --> SVC["FastAPI Services (dataset_service & analytics_service)"]
  PROC --> SVC
  REP --> SVC
  SVC --> API["11 Read-Only GET Routes (127.0.0.1:8000)"]
  API --> UI["React + TypeScript + Plotly Console (127.0.0.1:5173)"]
  UI --> DEMO["6 Sections + Guided Demo Mode"]
```

For the full directory layout and endpoint contract, see [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md).

## 4. Verified Benchmark Dataset Facts

| Asset / Metric | Verified Value | Source |
| --- | ---: | --- |
| Spatial grid | `64 × 64` (`4,096` cells, `100 m` resolution) | `reports/dataset_manifest.json` |
| Simulation interval & horizons | `10 min` steps · `+3` / `+6` step windows | `reports/dataset_manifest.json` |
| Scenarios | `3` (`CAL01` calibration; `BLIND01`, `BLIND02` blind) | `data/raw/scenario_catalog.csv` |
| Registered thermal sources | `4` (`DRONE_A`, `DRONE_B`, `SAT_A`, `GROUND_A`) | `data/raw/sensor_sources.csv` |
| Weather stations | `64` (`S00`–`S63`) | `reports/sensor_quality_report.json` |
| Configured checkpoints | `15` (steps `18, 30, 42, 54, 66` × 3 scenarios) | `data/raw/checkpoints.csv` |
| Raw thermal packets | `60,533` rows (`1,354` dups, `1,977` nulls, `2,102` `-999`) | `data/raw/thermal_packets.csv` |
| Raw weather packets | `4,087` rows (`171` dups, `721` nulls across 4 fields, `234` `-999`) | `data/raw/weather_packets.csv` |
| Cleaned checkpoint slices | `30` files (`178,704 → 174,437` rows; `4,267` dups removed) | `reports/checkpoint_cleaning_report.json` |
| Reference table duplicates removed | `245` (`90` terrain, `35` weather, `120` transitions) | `reports/reference_cleaning_report.json` |
| Validation suites passing | `63 / 63` (`19` inspection + `30` integrity + `14` reference) | `reports/*.json` |

## 5. Key Engineering Decisions
1. **Raw vs. cleaned transparency:** Pre-cleaning counts (`checkpoint_engine_report.json`) and post-cleaning CSV counts (`checkpoint_cleaning_report.json` / `data/processed/checkpoints/`) are explicitly separated rather than conflated.
2. **Causal cutoff enforcement:** Filtering by `cutoff_step` reads cleaned checkpoint slices and defensively filters `available_step <= cutoff_step`, reporting both `delayed_packets_excluded` and `future_event_packets_excluded`.
3. **Offline-first execution:** Zero external CDN/font dependencies; `plotly.js/dist/plotly-basic.min.js` is bundled locally inside Vite's build output.
4. **Zero-dependency testing:** `tests/` uses Python's standard library `unittest`, `urllib.request`, `tempfile`, and `unittest.mock` so all 22 checks run offline without installing `pytest` or `httpx2`.
5. **Defensive UI reliability:** Strict TypeScript API interfaces (no `any`), React `ErrorBoundary`, `15s` request timeouts, clear offline/connection-refused messaging, partial-degradation banners, and loading/empty/error states on every view.

## 6. Verification Summary
See [TEST_REPORT.md](TEST_REPORT.md) for the complete log: **22/22** backend & integrity `unittest` checks passing, **0 warnings / 0 errors** in `oxlint`, clean `tsc -b && vite build`, **0 external network requests**, **0 console errors**, and zero page-level horizontal overflow on desktop (`1440×900`) and mobile (`390×844`).
