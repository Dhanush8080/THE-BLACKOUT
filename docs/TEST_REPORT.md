# THE BLACKOUT — Stage 5 Test & Verification Report

**Date:** `2026-12-22`  
**Environment:** Windows PowerShell 5.1 · Python (`backend\venv\Scripts\python.exe`, FastAPI `0.168.4`, Uvicorn `0.58.0`, Pandas `3.1.2`) · Node / Vite `8.4.5` / React `19.3.1` / TypeScript `7.1.2` / `oxlint` `1.98.0`

---

## Overall Summary

| Suite | Passed | Failed | Warnings | Result |
| --- | --- | --- | --- | --- |
| Backend, Reliability & Data Integrity (`unittest`) | **22** | **0** | 0 failures (2 stdlib `HTTPError` cleanup notices) | **PASS** |
| Frontend Lint (`oxlint`) | **20 files** | **0** | **0** | **PASS** |
| Frontend Typecheck & Build (`tsc -b && vite build`) | **Clean** | **0** | 1 expected chunk-size notice (`plotly-basic`) | **PASS** |
| Live Browser Integration (6 sections, offline, desktop & mobile) | **All checks** | **0** | 0 console errors | **PASS** |

---

## 1. Automated Backend & Data Integrity Suite

Command:
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT
.\backend\venv\Scripts\python.exe -m unittest discover -s tests -v
```

Execution time: **`5.218s`** · Result: **`Ran 22 tests — OK`**

| Test Module | Test Case | Status |
| --- | --- | --- |
| `test_api_endpoints.py` | `test_root_and_health` (incl. CORS `http://localhost:5173`) | PASS |
| `test_api_endpoints.py` | `test_status_matches_manifest` | PASS |
| `test_api_endpoints.py` | `test_scenarios_and_files_match_manifest` | PASS |
| `test_api_endpoints.py` | `test_sensors_and_checkpoints_match_csvs` | PASS |
| `test_api_endpoints.py` | `test_quality_reports_endpoint_exposes_all_keys` | PASS |
| `test_api_endpoints.py` | `test_analytics_sensors_raw_and_filtered` | PASS |
| `test_api_endpoints.py` | `test_analytics_quality_counts` | PASS |
| `test_api_endpoints.py` | `test_analytics_availability_enforces_cutoff` | PASS |
| `test_api_endpoints.py` | `test_invalid_filter_params_return_400` | PASS |
| `test_api_endpoints.py` | `test_unknown_route_returns_404` | PASS |
| `test_data_integrity.py` | `test_raw_csv_checksums_unchanged` (10 raw CSVs) | PASS |
| `test_data_integrity.py` | `test_manifest_counts_match_actual_csvs` | PASS |
| `test_data_integrity.py` | `test_all_30_processed_checkpoints_valid_and_deduplicated` | PASS |
| `test_data_integrity.py` | `test_core_reference_cleaned_deduplicated` | PASS |
| `test_service_reliability.py` | `test_config_paths_exist` | PASS |
| `test_service_reliability.py` | `test_missing_manifest_raises_file_not_found` | PASS |
| `test_service_reliability.py` | `test_corrupt_manifest_json_raises_value_error` | PASS |
| `test_service_reliability.py` | `test_missing_optional_reports_return_none` | PASS |
| `test_service_reliability.py` | `test_missing_csv_raises_file_not_found` | PASS |
| `test_service_reliability.py` | `test_empty_csv_raises_value_error` | PASS |
| `test_service_reliability.py` | `test_analytics_missing_and_empty_csv` | PASS |
| `test_service_reliability.py` | `test_analytics_invalid_filters_raise_value_error` | PASS |

---

## 2. Raw Dataset Immutability Baseline (SHA-256)

All 10 original raw CSV files retained their `2026-12-21` modification timestamps and exact SHA-256 checksums:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `data/raw/calibration_truth.csv` | 512,096 | `714E413E4E30CCAD68E75DFAD3582C51ED493F14183B1FC38169B50D390A41FA` |
| `data/raw/checkpoints.csv` | 363 | `822E009F9234B89CEC03F8D5C046615C6830458CF98E1792B0CFB9CE3937DB77` |
| `data/raw/core_reference/historical_transitions.csv` | 422,732 | `6D9E1701BD7A789B891DC5E61C5715A72F71D27877876AE40F7BFFCE459E3744` |
| `data/raw/core_reference/resources.csv` | 169 | `97C6B4686413EA65EED007C21B7BF5C688BA43D4C2E9709F4E134B7FAB1E3D7B` |
| `data/raw/core_reference/terrain.csv` | 183,777 | `8429997840AC8EF97A2FE3C2A8E53D4553E62D5B45076F6BB939E1F9296E73CA` |
| `data/raw/core_reference/weather.csv` | 70,857 | `0754C27A5D2428B8646AE12B848071268E60338EB886F53A8AE46DABF18233AB` |
| `data/raw/scenario_catalog.csv` | 148 | `540100748F91166CC35E2CC0B4A731C93C2EC1F11D9A56A948F528502FC9F166` |
| `data/raw/sensor_sources.csv` | 409 | `89C02ED44E4312FCCF2F9D032E92047094D2F8CAA26D962314A6F44CBB246975` |
| `data/raw/thermal_packets.csv` | 3,693,413 | `1AB771D23B1EB62FD5D2DA2C8622960797A455D2CF562829A221EDBD40BF8071` |
| `data/raw/weather_packets.csv` | 298,769 | `038E5EA616394E53B2EE4A2889AA9B0B0474C5372277E16FE5E4CB5815347464` |

---

## 3. Frontend Static Analysis & Build

```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run lint
npm run build
```

- **`oxlint`**: `Found 0 warnings and 0 errors` (`20` files, `116` rules, `101ms`).
- **`tsc -b && vite build`**: Built cleanly in `3.12s` (`2,253` modules transformed):
  - `dist/index.html` — `0.49 kB` (`0.33 kB` gzip)
  - `dist/assets/index-CFsZ0oIJ.css` — `28.19 kB` (`5.95 kB` gzip)
  - `dist/assets/index-Dl68r3lh.js` — `1,465.22 kB` (`475.61 kB` gzip, includes bundled `plotly-basic.min.js` for offline use)

---

## 4. Live Browser Integration Checks (`http://127.0.0.1:5173`)

| Check | Observed Result | Status |
| --- | --- | --- |
| Offline-compatibility (external requests) | `50` network requests inspected; **0 external CDN / Google Fonts requests**. Only `127.0.0.1:5173` and `127.0.0.1:8000` accessed. | PASS |
| Console errors | **0** console errors across all views, filters, and viewports. | PASS |
| `#overview` (Mission Overview) | `10 / 10` manifest files, `3` scenarios (1 cal / 2 blind), `4` sensor sources, `15` checkpoints, `19/19` inspection, `30/30` integrity, `14/14` reference validation, `3,203` manifest missing values. | PASS |
| `#sensors` (Sensor Intelligence) | 3 Plotly charts rendered; `RAW STREAM` = `60,533` thermal packets; `CAL01` + `≤ Step 18` → `CLEANED CHECKPOINT ≤ S18` (`4,948`); `Clear filters` restored `60,533`. | PASS |
| `#quality` (Data Quality) | `3,210` raw missing, `4,512` duplicates cleaned, `3,049` raw sentinel/invalid, `63 / 63` validation checks; both Plotly charts rendered with zero tick clipping. | PASS |
| `#scenarios` (Scenario Data) | `CAL01`, `BLIND01`, `BLIND02` cards, `CAL01` binary truth distributions (`20,480` rows), and static `resources.csv` (`U1`–`U6`) disclaimer rendered. | PASS |
| `#checkpoints` (Checkpoint Timeline) | Horizontal timeline + 3 Plotly availability charts rendered; `Weather` + `CAL01` + `available_step ≤ 18` → `357` packets, `max avail: 18`. | PASS |
| `#inventory` (Dataset Inventory) | `10 / 10` files; search `"no_such_file_xyz"` displayed empty state cleanly; clearing restored all `10` entries. | PASS |
| Error state (prior Stage 4 check) | When backend port `8000` stopped, inline error panel with Retry button rendered cleanly without blanking the UI. | PASS |
| Desktop layout (`1440×900`) | Zero page-level horizontal overflow on `#overview` and `#quality`. | PASS |
| Mobile layout (`390×844`) | Single-column stacking with zero page-level horizontal overflow (`375.2px <= 390px`); wide tables scroll inside wrappers; Plotly charts resize to `297.6×270`. | PASS |

---

## 5. Stage 6 Final Demo Preparation Verification

Re-ran after adding always-visible chart captions, Scenario Explorer deep-link cross-filtering, live calibration metadata bindings, and explicit `CAL01` / `BLIND01` / `BLIND02` labels on Overview:

- **Backend `unittest` (`discover -s tests -v`):** **`22 / 22` passed, `0` failed** in **`5.825s`** (raw CSV SHA-256 checksums unchanged).
- **Frontend `oxlint`:** **`0` warnings, `0` errors** (`22` files, `116` rules, `167ms`).
- **Frontend `tsc -b && vite build`:** **PASS** (`2,255` modules, `3.10s`; `dist/assets/index-I6elTDrA.css` `6.63 kB` gzip, `dist/assets/index--VpK8s72.js` `482.36 kB` gzip).
- **Live Browser Checks (`http://127.0.0.1:5173`):**
  - `#overview` Project Brief & Scenario Registry explicitly label `CAL01` (calibration — truth available) vs. `BLIND01` / `BLIND02` (blind — truth withheld) — **PASS**.
  - **9 / 9 Plotly chart captions** visible with Demo Mode closed (`3` on `#sensors`, `2` on `#quality`, `1` on `#scenarios`, `3` on `#checkpoints`) — **PASS**.
  - Cross-section deep-linking: `BLIND01` → Step `30` **`Inspect`** → `#checkpoints` pre-filtered (`BLIND01`, `available_step ≤ 30`, `CLEANED ≤ S30`, `max avail: 30`); `BLIND01` → **`Open in Sensor Intelligence`** → `#sensors` pre-filtered (`BLIND01`) — **PASS**.
  - Guided Demo Mode stepped `1 / 6` → `6 / 6` and exited cleanly via **`Finish tour`** — **PASS**.
  - Offline safety: **`0` external network requests** (strictly `127.0.0.1:5173` and `127.0.0.1:8000`) — **PASS**.
  - Console errors: **`0`** — **PASS**.
  - Responsive overflow on `#overview` and `#scenarios` at `1440×900` and `390×844`: **`0` page-level horizontal overflow** — **PASS**.

---

## 6. Wildfire Engine Integration Verification

After integrating `engine/` (`C:\Users\Lenovo\Desktop\Fireline\fireline_project\fireline` → `engine/`), adding 4 read-only engine endpoints, building **Fire Forecast** (`#forecast`) and **Containment** (`#containment`), and expanding Guided Demo Mode to **8 steps**:

- **Backend, engine & cutoff invariance (`unittest discover -s tests -v`):** **`30 / 30` passed, `0` failed** in **`13.793s`**:
  - All `22` prior API, reliability, manifest, checkpoint, and raw SHA-256 checksum tests still pass.
  - All `7` new `test_engine_endpoints.py` tests pass (exact match against `maps.pkl`, `runs.pkl`, `model_card.json`, `validation_summary.csv`, `intervention_comparison.csv`; `CAL01`-only truth gating; HTTP `400` param validation; missing-output `404` error naming producer script; sanitized terrain masking all `70` `-999` `fuel_density` values so zero negative fuel values survive).
  - `test_cutoff_invariance.py` passed — heavily mutating thermal and weather packets with `available_step > 18` leaves filter state, wind, trust logs, and forecast arrays **bit-for-bit identical**.
- **Frontend `oxlint`:** **`0` warnings, `0` errors** (`25` files, `116` rules).
- **Frontend `tsc -b && vite build`:** **PASS** (`2,258` modules, `2.43s`; `dist/assets/index-Djq5hL8L.js` `490.05 kB` gzip).
- **Live browser verification (`http://127.0.0.1:5173`):**
  - `#forecast`: `64×64` terrain/heatmap/wind Canvas, `CAL01` truth outline toggle (hidden on `BLIND01`/`BLIND02`), sensor trust table & Plotly chart, `CAL01` validation metrics with optimism caveat — **PASS**.
  - `#containment`: Animated `64×64` Canvas with clamped `U1–U6` corner markers, teal treated firebreaks, Play/Pause & slider, aligned 3-strategy KPI comparison (`Not contained` when `containment_min` is `null`), synced Plotly area curve — **PASS**.
  - Guided Demo Mode stepped cleanly across `STEP 1 / 8` → `STEP 2 / 8` → `STEP 3 / 8` and exited cleanly — **PASS**.
  - Zero console errors, zero external CDN requests, and zero page-level horizontal overflow — **PASS**.

---

## 7. Known Non-Blocking Notes

- In **dev mode** (`npm run dev`), React StrictMode double-mounts components, causing an initial aborted fetch batch (`net::ERR_ABORTED`) before the active `HTTP 200` fetches complete. This does not occur in production builds (`npm run preview`).
- Python's `unittest` logs two benign `ResourceWarning` lines from `urllib.error.HTTPError` cleanup on intentional `400` / `404` negative tests.
- Vite prints a chunk-size advisory for the bundled `plotly-basic.min.js` library; code splitting can be added later if desired.
- Legacy `frontend/src/assets/` starter SVGs remain unreferenced and excluded from the production bundle.
