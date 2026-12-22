# Known Limitations & Scope Boundaries

## 1. Domain & Scope Boundaries
- **Synthetic benchmark only:** All displayed metrics, scenarios (`CAL01`, `BLIND01`, `BLIND02`), and sensor readings come strictly from the supplied synthetic benchmark dataset. Results must not be interpreted as real-world fire behavior or sensor accuracy measurements.
- **No prediction or containment engine:** This application focuses solely on benchmark inspection, data quality auditing, and availability reporting. It does **not** run wildfire spread models, risk forecasts, or operational firefighting/dispatch recommendations.
- **Static resource metadata:** Rows from `core_reference/resources.csv` (`U1`–`U6`) are shown purely as read-only input records, not live unit positions or deployment advice.

## 2. Preserved Raw Data Anomalies
- Original files in `data/raw/` are intentionally **unmodified** (verified by SHA-256 checksums in `tests/test_data_integrity.py`).
- Null values, `-999` sentinel placeholders, exact duplicates, mixed measurement units (`fraction`/`pct` and `m/s`/`km/h`), and out-of-range weather values (`wind_speed < 0`, `wind_from_deg` outside `[0, 360]`, `humidity_pct` outside `[0, 100]`) remain in raw CSVs for auditability.
- Core reference cleaning removed exact duplicate rows only (`245` removed); it did **not** impute remaining missing values (`fuel_moisture: 130`, `wind_speed: 75`, `moisture: 300`) or overwrite `terrain.csv` `fuel_density` `-999` sentinels (`70` remaining in cleaned terrain).

## 3. Architectural & Deployment Constraints
- **Local single-user design:** There is no authentication, RBAC, database, or multi-user write persistence. All FastAPI endpoints are read-only `GET` routes intended for local inspection (`127.0.0.1`).
- **In-memory CSV caching:** `analytics_service.py` caches up to 64 CSV DataFrames via `@lru_cache(maxsize=64)`. If processed CSVs are regenerated externally while `uvicorn` is running, restart `uvicorn` (or let `--reload` trigger) to refresh cached frames.
- **Fixed benchmark schema:** Filter validation checks `scenario_id`, `source_id`, and `cutoff_step` against the existing catalog CSVs. Adding new scenarios requires updating `data/` and regenerating `reports/` using the backend CLI scripts.

## 4. Known Tooling & UI Advisories (Non-Blocking)
- **Bundle size advisory:** Vite reports a >500 kB chunk notice because `plotly.js/dist/plotly-basic.min.js` is bundled locally for 100% offline chart rendering (`~475 kB` gzip total). Route-level dynamic imports could split it further in a future iteration.
- **Dev-mode double fetch:** Under `npm run dev`, React StrictMode double-mounts effects, logging aborted pre-mount fetch entries (`net::ERR_ABORTED`) before the active `HTTP 200` requests complete. Production builds (`npm run preview`) do not exhibit this.
- **Dev-mode floating icon:** Vite's embedded devtools button appears at the bottom-left corner in `npm run dev` only; it is disabled in production builds.
- **Stdlib `HTTPError` warnings:** Running `unittest` prints two benign `ResourceWarning` lines during intentional `400`/`404` negative HTTP tests.
- **Unreferenced starter assets:** Legacy template files in `frontend/src/assets/` (`hero.png`, `react.svg`, `vite.svg`) remain in the repository untouched and are excluded from production builds.

## 5. Potential Future Extensions (Out of Current Scope)
- Add unit-normalization views (converting `km/h` ↔ `m/s` and `pct` ↔ `fraction` strictly as non-destructive derived previews).
- Add spatial 2D grid heatmaps (`64 × 64` cell coverage visualization per source and checkpoint).
- Add dynamic code splitting (`React.lazy`) for Plotly-heavy views to shrink initial JS load.
