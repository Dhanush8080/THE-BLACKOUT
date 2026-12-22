# THE BLACKOUT — Synthetic Benchmark Console

An offline-compatible local inspection, data-quality auditing, and sensor-analytics platform for **THE BLACKOUT** synthetic benchmark dataset. Built with a Python **FastAPI** backend and a **React + TypeScript + Vite + Plotly** frontend styled in a light editorial palette (ivory, forest green, terracotta, and muted amber).

> **Scope notice:** This application is strictly focused on **synthetic benchmark inspection and reporting**. It does **not** perform real-world wildfire spread predictions or generate operational containment/firefighting recommendations. All original raw CSV files under `data/raw/` are preserved read-only.

---

## Dashboard Sections

| Section | Hash Route | Purpose |
| --- | --- | --- |
| **Mission Overview** | `#overview` | Readiness status, manifest/scenario/sensor/checkpoint KPIs, `64 × 64` grid specs, verification tiles, and quick navigation. |
| **Sensor Intelligence** | `#sensors` | Filterable sensor analytics (`scenario_id`, `source_id`, `cutoff_step`), Plotly packet-volume/unique-cell/quality-hint charts, unit splits, and searchable 64-station directory. |
| **Data Quality** | `#quality` | Raw vs. cleaned dataset comparison charts and table, missing-value and duplicate audits, `-999` sentinel and domain out-of-range checks, and expandable pass/fail validation suites (`63 / 63`). |
| **Scenario Data** | `#scenarios` | `CAL01` (calibration) and `BLIND01` / `BLIND02` (blind) registries, `CAL01` binary truth label distributions, core reference cleaning/validation matrix, and static `resources.csv` input metadata. |
| **Checkpoint Timeline** | `#checkpoints` | Horizontal cutoff schedule (`S18`–`S66`), expandable checkpoint rows, and **Packet Availability Analysis** (`event_step` vs. `available_step` Plotly charts, delay stats, pre-clean vs. cleaned comparisons enforcing `available_step <= cutoff_step`). |
| **Dataset Inventory** | `#inventory` | Searchable, filterable, sortable manifest registry with expandable schema column pills, null highlights, and pre-cleaning raw audit matrix. |

---

## Key Capabilities

- **100% offline-compatible:** Zero external CDN or Google Fonts requests at runtime; uses local editorial serif/sans/monospace stacks.
- **Guided Demo Mode:** Built-in 6-step presentation walkthrough (`Demo mode` toggle / `Start guided demo` button) with `←`/`→`/`Esc` keyboard navigation and plain-language explanations of every chart and metric.
- **Interactive Scenario Exploration:** Selectable `CAL01`, `BLIND01`, and `BLIND02` cards with calibration vs. blind distinction, Plotly comparison chart, and per-checkpoint cleaning/integrity rows.
- **Read-only backend API:** Serves 11 routes (including `/`, `/health`, 6 dataset/report endpoints, and 3 filtered analytics endpoints) backed by cached, read-only CSV/JSON access.
- **Raw vs. cleaned transparency:** Explicitly separates `RAW STREAM` statistics (including duplicates, nulls, `-999` sentinels, and out-of-range readings) from `CLEANED` deduplicated reference tables and checkpoint slices.
- **Strict cutoff enforcement:** Checkpoint-filtered endpoints read cleaned checkpoint CSVs and guarantee `available_step <= cutoff_step`.
- **Reliability safeguards:** React Error Boundary, 15s request timeouts, offline/connection-refused detection, partial-degradation banners, and loading/empty/error states.
- **Automated test suite:** 22 zero-dependency Python `unittest` tests covering endpoints, reliability/error paths, raw SHA-256 checksums, and checkpoint validity.

---

## Quick Start (Windows PowerShell)

### 1. Start the FastAPI Backend
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the Frontend Dashboard (New PowerShell Window)
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` in your browser. Interactive API docs are available at `http://127.0.0.1:8000/docs`.

### 3. Run Verification Checks
```powershell
# Backend tests (22 unittest checks)
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT
.\backend\venv\Scripts\python.exe -m unittest discover -s tests -v

# Frontend lint, typecheck & production build
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run lint
npm run build
```

---

## Documentation

- [Demo Guide (5-Minute Walkthrough)](docs/DEMO_GUIDE.md)
- [Technical Summary](docs/TECHNICAL_SUMMARY.md)
- [Project Architecture](docs/PROJECT_ARCHITECTURE.md)
- [Setup Guide (Windows PowerShell)](docs/SETUP_GUIDE.md)
- [Test Report](docs/TEST_REPORT.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
