# Project Architecture

## High-Level System Design

```mermaid
flowchart LR
  subgraph Data["Read-Only Benchmark Data"]
    RAW["data/raw/*.csv & core_reference/"]
    PROC["data/processed/checkpoints/ & core_reference/"]
    REP["reports/*.json"]
  end

  subgraph Backend["FastAPI Backend (backend/app/)"]
    CFG["config.py"]
    DS["services/dataset_service.py"]
    AS["services/analytics_service.py"]
    RT["api/routes.py"]
    MAIN["main.py (CORS + App)"]
  end

  subgraph Frontend["React + TypeScript + Vite (frontend/src/)"]
    CLIENT["api/client.ts (timeout + typed fetch)"]
    APP["App.tsx + ErrorBoundary + Sidebar"]
    VIEWS["6 Views (Overview, Sensors, Quality, Scenarios, Checkpoints, Inventory)"]
    PLOT["components/PlotlyChart.tsx (plotly-basic)"]
  end

  RAW --> DS
  REP --> DS
  RAW --> AS
  PROC --> AS
  REP --> AS
  CFG --> DS
  CFG --> AS
  DS --> RT
  AS --> RT
  RT --> MAIN
  MAIN -->|"HTTP JSON (127.0.0.1:8000)"| CLIENT
  CLIENT --> APP
  APP --> VIEWS
  VIEWS --> PLOT
```

---

## Directory Layout

```text
THE-BLACKOUT/
├── backend/
│   ├── app/
│   │   ├── api/routes.py               # FastAPI GET routes + HTTP status mapping
│   │   ├── services/
│   │   │   ├── dataset_service.py      # Manifest, reports, sensor/checkpoint CSV loaders
│   │   │   └── analytics_service.py    # Cached, filtered sensor/quality/availability analytics
│   │   ├── config.py                   # Centralized PROJECT_ROOT, DATA_RAW, DATA_PROCESSED, REPORTS
│   │   └── main.py                     # FastAPI app metadata, CORS, root & health endpoints
│   ├── *.py                            # Offline CLI pipeline scripts (manifest, cleaning, validation)
│   └── requirements.txt
├── data/
│   ├── raw/                            # Immutable original CSV datasets (SHA-256 verified)
│   └── processed/                      # Deduplicated reference tables & 30 checkpoint slices
├── reports/                            # Pre-computed JSON inspection, cleaning & validation reports
├── frontend/
│   ├── src/
│   │   ├── api/client.ts               # Typed fetch wrapper (15s timeout, offline errors)
│   │   ├── components/
│   │   │   ├── DataBars.tsx            # MetricBar & SegmentedBar UI primitives
│   │   │   ├── ErrorBoundary.tsx       # React Error Boundary around active view
│   │   │   ├── PlotlyChart.tsx         # Light-editorial Plotly wrapper (plotly-basic.min.js)
│   │   │   ├── Sidebar.tsx             # Accessible navigation rail + live status dot
│   │   │   └── StateViews.tsx          # LoadingShell, ErrorScreen, PartialWarningBanner, EmptyState
│   │   ├── types/
│   │   │   ├── api.ts                  # Strict TypeScript interfaces for all API payloads
│   │   │   └── plotly-basic.d.ts       # Module typing for lean plotly-basic bundle
│   │   ├── utils/
│   │   │   ├── chartTheme.ts           # Palette constants for Plotly
│   │   │   └── format.ts               # Number, percent, key, and time formatters
│   │   ├── views/                      # 6 dashboard sections
│   │   ├── App.tsx                     # Root state, hash routing, refresh, offline notice
│   │   ├── App.css                     # Light editorial layout & component styling
│   │   ├── index.css                   # Design tokens & local offline font stacks
│   │   └── navigation.ts               # Section metadata & eyebrows
│   └── package.json
├── tests/
│   ├── test_api_endpoints.py           # Live HTTP endpoint & CSV accuracy integration tests
│   ├── test_service_reliability.py     # Missing/corrupt JSON & CSV unit tests (tempdir isolated)
│   └── test_data_integrity.py          # Raw SHA-256, manifest, and 30-checkpoint checks
└── docs/                               # Architecture, setup, and test report docs
```

---

## Backend API Endpoints

All endpoints are read-only `GET` routes. `ValueError` (invalid query params, corrupt JSON, empty/invalid CSV) maps to HTTP `400`; `FileNotFoundError` maps to HTTP `404`; unexpected errors map to HTTP `500`.

| Route | Service Function | Description |
| --- | --- | --- |
| `GET /` | `main.root` | API banner and docs URL. |
| `GET /health` | `main.health` | Health status and API version. |
| `GET /api/status` | `dataset_service.get_dataset_status` | Readiness, file counts, grid and simulation specs. |
| `GET /api/scenarios` | `dataset_service.get_scenarios` | `CAL01`, `BLIND01`, `BLIND02` metadata from manifest. |
| `GET /api/files` | `dataset_service.get_file_inventory` | Manifest file registry (rows, columns, missing values). |
| `GET /api/sensors` | `dataset_service.get_sensor_sources` | 4 registered thermal sources from `sensor_sources.csv`. |
| `GET /api/checkpoints` | `dataset_service.get_checkpoints` | 15 configured cutoff rows from `checkpoints.csv`. |
| `GET /api/quality` | `dataset_service.get_quality_reports` | All existing JSON reports + summarized `sensor_quality`. |
| `GET /api/analytics/sensors` | `analytics_service.get_sensor_analytics` | Filtered (`scenario_id`, `source_id`, `cutoff_step`) source stats, unique cells, `-999` counts, quality-hint bins, and delay stats. |
| `GET /api/analytics/quality` | `analytics_service.get_quality_analytics` | Raw vs. cleaned comparison, `-999` and domain out-of-range checks, and validation suites. |
| `GET /api/analytics/availability` | `analytics_service.get_availability_analytics` | Filtered (`dataset`, `scenario_id`, `source_id`, `cutoff_step`) `event_step` / `available_step` counts, delay histogram & stats, and checkpoint series. |
| `GET /api/engine/forecast` | `engine_service.get_forecast` | Precomputed `64×64` probability grid (`burning`, `affected`, `new30`, `new60`), expected cells, wind vector, sanitized terrain, and `CAL01`-only truth outline. |
| `GET /api/engine/trust` | `engine_service.get_sensor_trust` | Per-step online sensor trust trajectory and latest source weights at cutoff. |
| `GET /api/engine/containment` | `engine_service.get_containment_run` | Animated per-step frames (`affected`, `burning`, `units_history`, `treat_step`), wind series, area curve, KPIs, and 3-strategy comparison. |
| `GET /api/engine/validation` | `engine_service.get_engine_validation` | `model_card.json`, `validation_summary.csv`, `validation_by_checkpoint.csv`, `intervention_comparison.csv`, `data_quality.json`, and terrain safety counts. |

> **Backward compatibility note:** In `/api/quality`, the legacy key `checkpoint_validation` continues to point to `checkpoint_engine_report.json`; explicit keys `checkpoint_engine`, `checkpoint_integrity` (`checkpoint_validation.json`), `checkpoint_cleaning`, `reference_audit`, and summarized `sensor_quality` are exposed alongside it.

---

## Raw vs. Cleaned Data Separation

- **`data/raw/`** is strictly read-only and contains duplicates, missing values, `-999` sentinels, and out-of-range weather values intentionally present in the benchmark.
- **`data/processed/`** stores deduplicated core reference CSVs and 30 deduplicated checkpoint slices (`available_step <= cutoff_step`).
- When a user selects a **`cutoff_step`** in **Sensor Intelligence** or **Checkpoint Timeline**, `analytics_service.py` reads strictly from `data/processed/checkpoints/` and tags the response `dataset_scope: "cleaned_checkpoint"`. Without a cutoff, it reads `data/raw/*` and tags `dataset_scope: "raw"`.

---

## Offline-First Design

- No external CDN stylesheets, font imports, or analytics scripts are loaded.
- `frontend/src/index.css` uses local editorial font stacks (`Georgia` / `Cambria`, `Segoe UI` / `system-ui`, `Cascadia Mono` / `Consolas`).
- Plotly charts bundle `plotly.js/dist/plotly-basic.min.js` directly inside Vite's build output (`dist/`).
- Automated backend tests use Python's standard library (`unittest`, `urllib.request`, `tempfile`, `unittest.mock`) with zero third-party test packages.
