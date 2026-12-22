import type { SectionId } from "../types/api";

export interface DemoExplanation {
  label: string;
  detail: string;
}

export interface DemoStep {
  section: SectionId;
  title: string;
  summary: string;
  tryAction: string;
  explanations: DemoExplanation[];
}

export const DEMO_STEPS: DemoStep[] = [
  {
    section: "overview",
    title: "Mission Overview",
    summary:
      "Start with benchmark readiness: all data files, grid geometry, simulation intervals, and verification suites are pulled live from the local read-only FastAPI backend.",
    tryAction:
      "Review the Project Brief below to frame the problem, approach, architecture, and explicit non-operational scope.",
    explanations: [
      {
        label: "Manifest Files & Total Rows",
        detail:
          "Counts verified entries in reports/dataset_manifest.json alongside summed indexed records across those files.",
      },
      {
        label: "Spatial Grid & Horizons",
        detail:
          "Defines the synthetic 64 × 64 grid (4,096 cells at 100 m resolution), 10-minute discrete step, and +3 / +6 step evaluation windows.",
      },
      {
        label: "Benchmark Verification Status",
        detail:
          "Aggregates pass/fail outcomes from dataset_inspection, checkpoint_validation, and reference_validation reports alongside manifest null counts.",
      },
    ],
  },
  {
    section: "sensors",
    title: "Sensor Intelligence",
    summary:
      "Compare the four heterogeneous thermal sources (DRONE_A, DRONE_B, SAT_A, GROUND_A) and 64 weather stations—spot mixed measurement units, missingness, and -999 sentinels.",
    tryAction:
      "Select Scenario = CAL01 and Checkpoint cutoff = ≤ Step 18 to see counts switch from the RAW STREAM to the CLEANED CHECKPOINT slice.",
    explanations: [
      {
        label: "Packet Counts by Sensor Source (Stacked Bar)",
        detail:
          "Separates non-null/non-sentinel readings (forest green), null values (amber), and -999 sentinel placeholders (terracotta) per source.",
      },
      {
        label: "Unique Cells Observed",
        detail:
          "Measures spatial coverage against the dashed 4,096-cell full-grid reference line. Fixed GROUND_A anchors cover fewer cells than broad SAT_A sweeps.",
      },
      {
        label: "Quality Score Distribution",
        detail:
          "Bins raw quality_hint values from 0.00 to 1.00 across each source so reliability shifts between sensors are immediately visible.",
      },
    ],
  },
  {
    section: "quality",
    title: "Data Quality Audit",
    summary:
      "Separate raw supplied CSV artifacts from cleaned deduplicated outputs. Every -999 sentinel and out-of-range reading is surfaced read-only without mutating raw files.",
    tryAction:
      "Filter the sentinel table to RAW vs. CLEANED and expand Checkpoint File Integrity to inspect all 30 processed snapshot checks.",
    explanations: [
      {
        label: "Exact Duplicate Rows (Grouped Bar)",
        detail:
          "Contrasts pre-cleaning duplicate rows against post-cleaning counts for reference tables and the 30-file checkpoint aggregate.",
      },
      {
        label: "Missing-Value Counts (Grouped Bar)",
        detail:
          "Highlights where nulls remain intentionally un-imputed across raw and cleaned CSV tables (preserving raw evidence rather than fabricating values).",
      },
      {
        label: "Sentinel & Invalid Checks",
        detail:
          "Computed directly from CSVs to flag -999 placeholders and domain anomalies (e.g., negative wind speeds, headings outside [0, 360], humidity > 100%).",
      },
    ],
  },
  {
    section: "scenarios",
    title: "Scenario Data",
    summary:
      "Explore the three benchmark scenarios side by side: CAL01 (calibration split with truth label inspection) versus BLIND01 and BLIND02 (blind evaluation splits).",
    tryAction:
      "Click CAL01, BLIND01, and BLIND02 cards to compare cleaned usable thermal packets and per-checkpoint integrity checks.",
    explanations: [
      {
        label: "Calibration vs. Blind Split",
        detail:
          "Only CAL01 includes calibration_truth.csv class distributions; BLIND01 and BLIND02 withhold ground truth to prevent overfitting.",
      },
      {
        label: "Cleaned Usable Thermal Chart",
        detail:
          "Compares deduplicated packet counts available at each checkpoint step (18, 30, 42, 54, 66) across all three scenarios.",
      },
      {
        label: "Static Unit Metadata (resources.csv)",
        detail:
          "Read-only synthetic input table documenting unit positions, speeds, capacities, and cooldowns—no dispatch recommendations are generated.",
      },
    ],
  },
  {
    section: "checkpoints",
    title: "Checkpoint Timeline",
    summary:
      "Verify causal packet availability: telemetry is included at a checkpoint only when available_step <= cutoff_step, eliminating future-information leakage.",
    tryAction:
      "Toggle Dataset = Weather, pick CAL01, and set Cutoff filter = available_step ≤ 18 to observe the dashed cutoff line and zero future leakage.",
    explanations: [
      {
        label: "Event vs. Available Step (Line Chart)",
        detail:
          "Compares when an observation occurred (event_step) against when it arrived (available_step). Delayed packets create the visible shift between curves.",
      },
      {
        label: "Arrival Delay Distribution & Stats",
        detail:
          "Plots integer arrival delay (available_step − event_step) alongside descriptive min, p25, median, mean, std, p75, p90, and max statistics.",
      },
      {
        label: "Pre-Clean vs. Cleaned vs. Delayed Excluded",
        detail:
          "Contrasts pre-cleaning checkpoint counts against deduplicated CSV row counts and packets excluded because they arrived after the cutoff.",
      },
    ],
  },
  {
    section: "inventory",
    title: "Dataset Inventory",
    summary:
      "Close the walkthrough with full schema traceability: inspect every manifest entry, column pill, missing-value count, and raw inspection audit row.",
    tryAction:
      "Search for 'fuel_moisture' and expand Terrain Cleaned to show exact column schemas and highlighted null fields.",
    explanations: [
      {
        label: "Expandable Manifest Cards",
        detail:
          "Lists every column name from dataset_manifest.json with terracotta badges marking columns that contain null records.",
      },
      {
        label: "Raw Dataset Audit Matrix",
        detail:
          "Cross-references pre-cleaning row counts, exact duplicates, duplicate packet IDs, -999 sentinel totals, and missing-column checks.",
      },
      {
        label: "Reproducible Verification",
        detail:
          "All 10 raw CSVs are protected by SHA-256 checksums in tests/test_data_integrity.py and remain completely unmodified.",
      },
    ],
  },
];
