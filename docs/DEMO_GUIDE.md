# Hackathon Demo Guide (5-Minute Walkthrough)

Use the built-in **Demo mode** button in the top-right corner (or **Start guided demo** on Mission Overview) to step judges through all **eight** dashboard sections using `Prev` / `Next` buttons or keyboard arrows (`←` / `→` / `Esc`).

## Engine Highlights During Demo
- **Step 2 — Fire Forecast (`#forecast`):** Toggle **`Truth outline: On`** on `CAL01`, hover any cell on the `64×64` Canvas, switch layers (`Burning now`, `Affected now`, `New in 30 min`, `New in 60 min`), then switch to `BLIND01` to show truth is withheld. Highlight the `CAL01` optimism caveat.
- **Step 3 — Containment Planner (`#containment`):** Press **`Play`** on `Optimised` (`6 units`) to animate crew markers (`U1`–`U6`) building teal firebreaks while the Plotly area cursor moves across `t = 3 h..12 h`. Point out `"Not contained"` (never inventing a containment time) and the simulator/crew-action assumptions.

---

## Suggested 5-Minute Script

### 1. Mission Overview (`#overview` — 45 sec)
- **Say:** *"THE BLACKOUT is an offline-compatible benchmark inspection and quality-auditing platform for delayed, noisy, multi-source synthetic sensor data."*
- **Point out:**
  - `DATASET READY` badge (`10 / 10` manifest files, `102,760` indexed rows) pulled live from FastAPI.
  - **Project Brief** cards explaining Problem, Approach, Architecture, and explicit Scope & Limitations (no real-world wildfire prediction or operational containment recommendations).
  - **Benchmark verification status:** `19/19` dataset inspection, `30/30` checkpoint integrity, `14/14` reference validation, `3,203` manifest missing values.

### 2. Sensor Intelligence (`#sensors` — 60 sec)
- **Say:** *"Real-world-style sensor feeds don't agree: they sample different areas, mix units, drop values, and emit `-999` sentinels."*
- **Live interaction:**
  1. Show initial **`RAW STREAM`** state: `60,533` thermal packets, `4,031` unique cells (`98.4%` of the `4,096` grid).
  2. Set **Scenario = `CAL01`** and **Checkpoint cutoff = `≤ Step 18`**.
  3. Watch the badge switch to **`CLEANED CHECKPOINT ≤ S18`**, thermal packets drop to **`4,948`**, and unique cells to **`2,214`**.
  4. Point at the dashed red line (`Full grid (4,096)`) on the unique-cells Plotly chart and the stacked null/`-999` bars.

### 3. Data Quality (`#quality` — 45 sec)
- **Say:** *"Rather than silently overwriting problems, we keep raw CSVs immutable and compare raw vs. cleaned statistics transparently."*
- **Live interaction:**
  1. Point out KPIs: `3,210` raw missing cells, `4,512` duplicates cleaned (`4,267` checkpoint + `245` reference), `3,049` raw sentinel/invalid values, `63 / 63` validation checks passed.
  2. Click the **`RAW`** and **`CLEANED`** filter pills on the sentinel table (`10` raw anomaly rules vs. `1` cleaned: `terrain` `fuel_density` `-999` = `70`).
  3. Expand **Checkpoint File Integrity** to show all `30 / 30` `PASS` snapshot rows.

### 4. Scenario Data (`#scenarios` — 60 sec)
- **Say:** *"Evaluation integrity depends on separating calibration from blind splits."*
- **Live interaction:**
  1. Click **`CAL01`** (`calibration` — paired with `calibration_truth.csv`, `20,480` rows), then click **`BLIND01`** and **`BLIND02`** (`blind` — ground truth intentionally withheld).
  2. Highlight the Plotly bar chart dimming unselected scenarios and the table showing pre-clean vs. cleaned thermal packets, duplicates removed, `0` future leakage, and `PASS` status for all 5 cutoffs.
  3. Click **`Inspect →`** on any checkpoint row (or **`Open in Sensor Intelligence`**) to jump straight to pre-filtered views for that scenario and cutoff.
  4. Note that `resources.csv` (`U1`–`U6`) is displayed strictly as static synthetic input metadata.

### 5. Checkpoint Timeline (`#checkpoints` — 60 sec)
- **Say:** *"Every checkpoint enforces `available_step <= cutoff_step` so delayed packets cannot leak future information into earlier evaluations."*
- **Live interaction:**
  1. Toggle **Dataset = `Weather`**, filter **`CAL01`**, and choose **`Cutoff filter = available_step ≤ 18`**.
  2. Show **`Returned packets = 357`**, **`Delayed excluded = 41`**, **`Future excluded = 952`**, and the dashed terracotta **`Cutoff S18`** line on the `event_step` vs. `available_step` Plotly chart.
  3. Highlight the descriptive delay stats (`min / p25 / med / mean / std / p75 / p90 / max`).

### 6. Dataset Inventory (`#inventory` — 30 sec)
- **Say:** *"Every column, null count, and raw inspection metric is traceable back to its exact CSV and verified by SHA-256 checksums."*
- **Live interaction:** Search `"fuel_moisture"`, expand **`Terrain Cleaned`**, and show the terracotta `fuel_moisture 130 null` chip. Close by mentioning the `22/22` offline `unittest` suite (`docs/TEST_REPORT.md`).
