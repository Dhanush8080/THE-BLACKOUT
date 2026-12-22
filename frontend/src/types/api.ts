export type SectionId =
  | "overview"
  | "sensors"
  | "quality"
  | "scenarios"
  | "checkpoints"
  | "inventory";

export interface GridSpec {
  width: number;
  height: number;
  cell_count: number;
  cell_resolution_m: number;
}

export interface SimulationSpec {
  step_minutes: number;
  forecast_horizons_steps: number[];
}

export interface DatasetStatus {
  project: string;
  data_type: string;
  status: "ready" | "incomplete" | string;
  files_found: number;
  files_expected: number;
  grid: GridSpec | null;
  simulation: SimulationSpec | null;
}

export interface ScenarioInfo {
  split: "calibration" | "blind" | string;
  initial_step: number;
  last_truth_step: number;
  initial_ignition_cell: string;
}

export type ScenariosMap = Record<string, ScenarioInfo>;

export interface SensorSource {
  source_id: string;
  sensor_type: string;
  thermal_units: string;
  description: string;
}

export interface CheckpointRecord {
  scenario_id: string;
  cutoff_step: number;
  cutoff_minute: number;
  forecast_horizon_steps_1: number;
  forecast_horizon_steps_2: number;
}

export interface FileInventoryEntry {
  exists: boolean;
  rows?: number;
  columns?: string[];
  missing_values?: Record<string, number>;
}

export type FileInventoryMap = Record<string, FileInventoryEntry>;

export interface PacketTimingReport {
  event_step_min: number;
  event_step_max: number;
  available_step_min: number;
  available_step_max: number;
  arrival_delay_distribution: Record<string, number>;
  invalid_arrival_records: number;
}

export interface InspectionFileReport {
  path: string;
  rows: number;
  columns: string[];
  missing_values: Record<string, number>;
  exact_duplicate_rows: number;
  missing_expected_columns: string[];
  timing?: PacketTimingReport;
  duplicate_packet_ids?: number;
  sentinel_values?: Record<string, number>;
  label_values?: Record<string, number[]>;
}

export interface InspectionCheck {
  name: string;
  passed: boolean;
  details: string;
}

export interface DatasetInspectionReport {
  project: string;
  files: Record<string, InspectionFileReport>;
  checks: InspectionCheck[];
  errors: string[];
  warnings: string[];
  summary: {
    total_files_expected: number;
    files_found: number;
    checks_passed: number;
    checks_failed: number;
    errors: number;
    warnings: number;
  };
}

export interface CheckpointEngineEntry {
  scenario_id: string;
  cutoff_step: number;
  cutoff_minute: number;
  filter_rule: string;
  thermal: {
    total_scenario_packets: number;
    usable_packets: number;
    delayed_packets_excluded: number;
    future_event_packets_available: number;
    unique_sources: number;
    unique_cells_observed: number;
    source_distribution: Record<string, number>;
  };
  weather: {
    total_scenario_packets: number;
    usable_packets: number;
    delayed_packets_excluded: number;
    future_event_packets_available: number;
    unique_stations: number;
  };
  outputs: {
    thermal_file: string;
    weather_file: string;
  };
}

export interface CheckpointEngineReport {
  project: string;
  engine: string;
  scenarios_processed: string[];
  checkpoint_count: number;
  filter_rule: string;
  checkpoints: CheckpointEngineEntry[];
}

export interface CheckpointIntegrityItem {
  file: string;
  scenario: string;
  cutoff_step: number;
  type: "thermal" | "weather" | string;
  passed: boolean;
  errors: string[];
  records: number;
  duplicate_packet_ids: number;
}

export interface CheckpointIntegrityReport {
  project: string;
  validation: string;
  files_checked: number;
  passed: number;
  failed: number;
  results: CheckpointIntegrityItem[];
}

export interface CheckpointCleaningReport {
  project: string;
  operation: string;
  files_processed: number;
  total_rows_before: number;
  total_rows_after: number;
  total_duplicates_removed: number;
  files: Array<{
    file: string;
    rows_before: number;
    rows_after: number;
    exact_duplicates_removed: number;
  }>;
}

export interface ReferenceValidationEntry {
  rows: number;
  checks: Record<string, boolean>;
  missing_values: Record<string, number>;
}

export interface ReferenceCleaningEntry {
  file: string;
  original_rows: number;
  cleaned_rows: number;
  duplicates_removed: number;
  remaining_duplicates: number;
  missing_values: Record<string, number>;
}

export interface ReferenceAuditEntry {
  rows: number;
  columns: string[];
  exact_duplicate_rows: number;
  missing_values: Record<string, number>;
  sentinel_minus_999?: Record<string, number>;
  unique_cells?: number;
  duplicate_cell_rows?: number;
  duplicate_cell_examples?: string[];
  speed_units?: Record<string, number>;
  scenario_id_type?: string;
  scenario_id_values?: Array<string | number>;
}

export interface CalibrationInspectionReport {
  rows: number;
  columns: string[];
  missing_values: Record<string, number>;
  exact_duplicates: number;
  scenarios: string[];
  checkpoint_steps: number[];
  label_distributions: Record<string, Record<string, number>>;
}

export interface ResourceRecord {
  unit_id: string;
  start_cell: string;
  speed_m_per_min: number;
  capacity_cells: number;
  cooldown_min: number;
}

export interface ScenarioMetadataReport {
  scenario_catalog?: { rows: number; columns: string[]; records: ScenarioInfo[] };
  checkpoints?: { rows: number; columns: string[]; records: CheckpointRecord[] };
  resources?: { rows: number; columns: string[]; missing_values: Record<string, number>; records: ResourceRecord[] };
  sensor_sources?: { rows: number; columns: string[]; records: SensorSource[] };
}

export interface QualityHintSummary {
  min: number | null;
  max: number | null;
  mean: number | null;
  exact_one_count: number;
  missing_count: number;
  bins: Record<string, number>;
}

export interface ThermalSourceQuality {
  total_packets: number;
  missing_thermal_values: number;
  unique_cells: number;
  duplicate_packet_ids: number;
  thermal_unit_distribution: Record<string, number>;
  arrival_delay: {
    minimum_steps: number | null;
    average_steps: number | null;
    maximum_steps: number | null;
  };
  quality_hint_summary: QualityHintSummary;
}

export interface WeatherStationQuality {
  total_packets: number;
  missing_values: Record<string, number>;
  speed_unit_distribution: Record<string, number>;
  arrival_delay: {
    minimum_steps: number | null;
    average_steps: number | null;
    maximum_steps: number | null;
  };
}

export interface SensorQualitySummaryReport {
  project: string;
  analysis: string;
  scope: string;
  thermal_sources: Record<string, ThermalSourceQuality>;
  weather_summary: {
    station_count: number;
    total_packets: number;
    missing_values: Record<string, number>;
    speed_unit_distribution: Record<string, number>;
    arrival_delay: {
      minimum_steps: number | null;
      average_steps: number | null;
      maximum_steps: number | null;
    };
  };
  weather_stations: Record<string, WeatherStationQuality>;
}

export interface QualityReports {
  dataset_inspection: DatasetInspectionReport | null;
  checkpoint_validation: CheckpointEngineReport | null;
  checkpoint_engine?: CheckpointEngineReport | null;
  checkpoint_integrity?: CheckpointIntegrityReport | null;
  checkpoint_cleaning?: CheckpointCleaningReport | null;
  reference_validation: Record<string, ReferenceValidationEntry> | null;
  reference_audit?: Record<string, ReferenceAuditEntry> | null;
  calibration_inspection: CalibrationInspectionReport | null;
  scenario_metadata: ScenarioMetadataReport | null;
  reference_cleaning: Record<string, ReferenceCleaningEntry> | null;
  sensor_quality?: SensorQualitySummaryReport | null;
}

export interface EndpointError {
  endpoint: string;
  message: string;
  status?: number;
}

export interface DashboardData {
  status: DatasetStatus;
  scenarios: ScenariosMap;
  sensors: SensorSource[];
  checkpoints: CheckpointRecord[];
  files: FileInventoryMap;
  quality: QualityReports | null;
  warnings: EndpointError[];
  fetchedAt: Date;
}

/* ---------- Stage 4: Analytics Endpoint Types ---------- */

export interface DelayStats {
  count: number;
  min: number | null;
  p25: number | null;
  median: number | null;
  mean: number | null;
  p75: number | null;
  p90: number | null;
  max: number | null;
  std: number | null;
}

export interface SensorAnalyticsSourceItem {
  source_id: string;
  sensor_type: string;
  thermal_units: string;
  description: string;
  total_packets: number;
  unique_cells: number;
  missing_thermal_values: number;
  sentinel_minus_999: number;
  duplicate_packet_ids: number;
  exact_duplicate_rows: number;
  thermal_unit_distribution: Record<string, number>;
  quality_hint_summary: QualityHintSummary;
  arrival_delay_stats: DelayStats;
}

export interface SensorAnalyticsResponse {
  dataset_scope: "raw" | "cleaned_checkpoint";
  filter_rule: string;
  filters: {
    scenario_id: string | null;
    source_id: string | null;
    cutoff_step: number | null;
  };
  grid_cell_count: number;
  total_thermal_packets: number;
  total_unique_cells_observed: number;
  available_scenarios: string[];
  available_sources: string[];
  available_cutoffs: number[];
  sources: SensorAnalyticsSourceItem[];
  weather_summary: {
    total_packets: number;
    station_count: number;
    exact_duplicate_rows: number;
    duplicate_packet_ids: number;
    missing_values: Record<string, number>;
    speed_unit_distribution: Record<string, number>;
    arrival_delay_stats: DelayStats;
  };
}

export interface DatasetQualityStatsBlock {
  rows: number;
  columns: string[];
  missing_values: Record<string, number>;
  missing_total: number | null;
  exact_duplicate_rows: number;
  duplicate_packet_ids: number | null;
  sentinel_minus_999: Record<string, number>;
  sentinel_total: number | null;
}

export interface QualityDatasetComparison {
  key: string;
  label: string;
  note: string;
  raw: DatasetQualityStatsBlock;
  cleaned: DatasetQualityStatsBlock | null;
}

export interface InvalidValueCheck {
  dataset: string;
  scope: "raw" | "cleaned" | string;
  column: string;
  rule: string;
  count: number;
}

export interface ValidationSuiteItem {
  name: string;
  passed: boolean;
  details: string;
}

export interface ValidationSuite {
  key: string;
  label: string;
  source_report: string;
  scope: "raw" | "cleaned" | string;
  total: number;
  passed: number;
  failed: number;
  items: ValidationSuiteItem[];
}

export interface QualityAnalyticsResponse {
  summary: {
    raw_missing_total_csv: number;
    raw_duplicates_total_including_checkpoints: number;
    checkpoints_duplicates_removed: number;
    reference_duplicates_removed: number;
    sentinel_and_invalid_total_raw: number;
    validation_passed: number;
    validation_failed: number;
    validation_total: number;
  };
  datasets: QualityDatasetComparison[];
  invalid_checks: InvalidValueCheck[];
  validation_suites: ValidationSuite[];
}

export interface StepCountPoint {
  step: number;
  count: number;
}

export interface CheckpointAvailabilityPoint {
  scenario_id: string;
  cutoff_step: number;
  cutoff_minute: number;
  pre_clean_usable_packets: number;
  cleaned_usable_packets: number;
  duplicates_removed: number;
  delayed_packets_excluded: number;
  unique_cells_observed: number | null;
}

export interface AvailabilityAnalyticsResponse {
  dataset: "thermal" | "weather";
  dataset_scope: "raw" | "cleaned_checkpoint";
  filter_rule: string;
  filters: {
    scenario_id: string | null;
    source_id: string | null;
    cutoff_step: number | null;
  };
  total_packets: number;
  raw_total_packets: number;
  delayed_packets_excluded: number;
  future_event_packets_excluded: number;
  max_available_step: number | null;
  max_event_step: number | null;
  event_step_counts: StepCountPoint[];
  available_step_counts: StepCountPoint[];
  delay_stats: DelayStats;
  delay_histogram: StepCountPoint[];
  checkpoint_series: CheckpointAvailabilityPoint[];
}
