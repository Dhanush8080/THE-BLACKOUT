# THE BLACKOUT — Offline Wildfire Intelligence & Benchmark Console

An offline-compatible local platform combining **data inspection / quality auditing** with a **wildfire spread, particle-filter forecasting, and containment-planning engine** on the 64×64 synthetic benchmark. Built with Python **FastAPI**, **NumPy/Pandas/scikit-learn**, and a **React + TypeScript + Vite + Plotly + HTML5 Canvas** frontend styled in a light editorial palette (ivory, forest green, terracotta, and muted amber).

> **Important limitations:**
> - **Only one labelled scenario (`CAL01`)** is provided, and spread settings were fitted on it, so leave-one-checkpoint-out scores are optimistic. Blind accuracy is unknown.
> - **Containment results come from our own simulator** and compare strategies only—they are not real-world savings.
> - **The fire is usually not fully contained** (`<10%` of simulated futures out by 12 h); no containment time is reported when it did not happen.
> - **Crew action is our assumption:** straight-line travel at unit speed, treat up to `capacity_cells` nearby cells on arrival, then cool down.
> - All original raw CSV files in `data/raw/` are preserved untouched.

---

## Dashboard Sections (8 Total)

| Section | Hash Route | Purpose |
| --- | --- | --- |
| **Mission Overview** | `#overview` | Readiness status, manifest KPIs, Project Brief, grid specs, verification tiles, and Demo launcher. |
| **Fire Forecast** | `#forecast` | Interactive `64×64` probability heatmaps (`burning`, `affected`, `new30`, `new60`), wind arrow, hover cell inspector, `CAL01`-only truth outline, online sensor trust table & Plotly chart, and `CAL01` validation metrics. |
| **Containment** | `#containment` | Animated `64×64` strategy replay (`No action`, `Nearest front`, `Optimised`; `2`, `4`, `6` units) with Play/Pause, time slider, firebreaks, `U1`–`U6` crew markers, KPI comparison table, and synced area-over-time Plotly chart. |
| **Sensor Intelligence** | `#sensors` | Filterable sensor analytics (`scenario_id`, `source_id`, `cutoff_step`), Plotly comparison charts, unit splits, and searchable 64-station directory. |
| **Data Quality** | `#quality` | Raw vs. cleaned comparison charts and matrix, `-999` sentinel & domain out-of-range audits, and expandable pass/fail validation suites (`63 / 63`). |
| **Scenario Data** | `#scenarios` | Selectable `CAL01` (calibration) and `BLIND01` / `BLIND02` (blind) explorer with deep-link buttons to `#sensors` and `#checkpoints`. |
| **Checkpoint Timeline** | `#checkpoints` | Cutoff schedule (`S18`–`S66`) and Packet Availability Analysis enforcing `available_step <= cutoff_step`. |
| **Dataset Inventory** | `#inventory` | Searchable manifest registry with expandable schema column pills, null highlights, and raw audit matrix. |

---

## Quick Start (Windows PowerShell)

### 1. Start the FastAPI Backend
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the Frontend Console (New PowerShell Window)
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run dev -- --host 127.0.0.1 --port 5173
```

Open **`http://127.0.0.1:5173`**. Interactive API docs: `http://127.0.0.1:8000/docs`.

### 3. Re-Run Engine Outputs (Optional — precomputed outputs are included in `engine/outputs/`)
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\engine
..\backend\venv\Scripts\python.exe run_pipeline.py
..\backend\venv\Scripts\python.exe run_containment.py
```

### 4. Run Automated Tests, Lint & Build
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT
.\backend\venv\Scripts\python.exe -m unittest discover -s tests -v

cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run lint
npm run build
```

---

## Documentation

- [Demo Guide](docs/DEMO_GUIDE.md)
- [Technical Summary](docs/TECHNICAL_SUMMARY.md)
- [Project Architecture](docs/PROJECT_ARCHITECTURE.md)
- [Setup Guide (Windows PowerShell)](docs/SETUP_GUIDE.md)
- [Test Report](docs/TEST_REPORT.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
