import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Database,
  Grid3x3,
  Layers3,
  Presentation,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { EmptyState } from "../components/StateViews";
import type { DashboardData, SectionId } from "../types/api";
import { formatNumber, formatTime, sumRecordValues } from "../utils/format";

interface OverviewViewProps {
  data: DashboardData;
  onNavigate: (section: SectionId) => void;
  onStartDemo: () => void;
  demoActive: boolean;
}

export function OverviewView({
  data,
  onNavigate,
  onStartDemo,
  demoActive,
}: OverviewViewProps) {
  const { status, scenarios, sensors, checkpoints, files, quality, fetchedAt } = data;
  const scenarioEntries = Object.entries(scenarios);
  const fileEntries = Object.entries(files);
  const isReady = status.status === "ready";

  const totalManifestRows = fileEntries.reduce(
    (acc, [, entry]) => acc + (entry.rows ?? 0),
    0,
  );
  const totalMissingValues = fileEntries.reduce(
    (acc, [, entry]) => acc + sumRecordValues(entry.missing_values),
    0,
  );

  const inspection = quality?.dataset_inspection;
  const integrity = quality?.checkpoint_integrity;
  const refCleaning = quality?.reference_cleaning;
  const refValidation = quality?.reference_validation;
  const totalRefDupRemoved = refCleaning
    ? Object.values(refCleaning).reduce((acc, r) => acc + r.duplicates_removed, 0)
    : null;
  const refChecksPassed = refValidation
    ? Object.values(refValidation).reduce(
        (acc, entry) => acc + Object.values(entry.checks).filter(Boolean).length,
        0,
      )
    : null;
  const refChecksTotal = refValidation
    ? Object.values(refValidation).reduce(
        (acc, entry) => acc + Object.values(entry.checks).length,
        0,
      )
    : null;

  const grid = status.grid;
  const simulation = status.simulation;

  return (
    <div className="view-stack">
      <section className="hero-banner">
        <div className="hero-copy">
          <span className="eyebrow">
            {(status.data_type || "SYNTHETIC BENCHMARK").toUpperCase()} · OVERVIEW
          </span>
          <h2>Resilient intelligence under partial observability.</h2>
          <p>
            Inspection and verification console for{" "}
            <strong>{status.project}</strong> — a synthetic benchmark dataset covering
            delayed multi-source telemetry, calibration and blind scenario splits, and
            checkpoint integrity audits.
          </p>
        </div>

        <div className="hero-meta">
          <div className={`status-pill ${isReady ? "forest" : "amber"}`}>
            {isReady ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            <span>{isReady ? "DATASET READY" : "DATASET INCOMPLETE"}</span>
          </div>
          {!demoActive && (
            <button type="button" className="btn-primary" onClick={onStartDemo}>
              <Presentation size={15} aria-hidden="true" />
              Start guided demo
            </button>
          )}
          <div className="hero-submeta">
            <span>Last synced {formatTime(fetchedAt)}</span>
            <span className="mono">
              {status.files_found} / {status.files_expected} manifest files
            </span>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Project brief">
        <div className="panel-head compact">
          <div>
            <span className="eyebrow">PROJECT BRIEF</span>
            <h3>Hackathon submission summary</h3>
          </div>
          <span className="scope-badge cleaned">OFFLINE-READY</span>
        </div>

        <div className="brief-grid">
          <article className="brief-card">
            <span className="brief-label">Problem</span>
            <p>
              Synthetic multi-source sensor streams arrive late, duplicate packets, mix
              units, and contain <span className="mono">-999</span> sentinels—making
              benchmark verification unreliable without strict cutoff and quality auditing.
            </p>
          </article>
          <article className="brief-card">
            <span className="brief-label">Approach</span>
            <p>
              Preserve <span className="mono">data/raw/</span> unchanged, separate{" "}
              <span className="mono">CAL01</span> (calibration) from{" "}
              <span className="mono">BLIND01</span>/<span className="mono">BLIND02</span>{" "}
              (blind splits), enforce{" "}
              <span className="mono">available_step &lt;= cutoff_step</span>, and back
              every count with automated CSV cross-checks.
            </p>
          </article>
          <article className="brief-card">
            <span className="brief-label">Architecture</span>
            <p>
              Read-only FastAPI backend (15 routes covering datasets, analytics, and
              precomputed wildfire engine outputs) paired with React, TypeScript, Vite,
              offline Plotly charts, and 64×64 Canvas replay views.
            </p>
          </article>
          <article className="brief-card">
            <span className="brief-label">Scope &amp; Limitations</span>
            <p>
              Only <span className="mono">CAL01</span> is labelled, so validation scores
              are optimistic. Containment compares strategies inside our own simulator
              under assumed crew actions—never real-world operational savings.
            </p>
          </article>
        </div>
      </section>

      <section className="metrics-grid" aria-label="Key dataset metrics">
        <article className="kpi-card">
          <div className="kpi-head">
            <Database size={16} />
            <span>MANIFEST FILES</span>
          </div>
          <strong>
            {status.files_found}
            <small> / {status.files_expected}</small>
          </strong>
          <span className="kpi-foot">
            {formatNumber(totalManifestRows)} total indexed rows
          </span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <Layers3 size={16} />
            <span>SCENARIOS</span>
          </div>
          <strong>{scenarioEntries.length}</strong>
          <span className="kpi-foot">
            {scenarioEntries.filter(([, s]) => s.split === "calibration").length}{" "}
            calibration ·{" "}
            {scenarioEntries.filter(([, s]) => s.split === "blind").length} blind
          </span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <Radio size={16} />
            <span>SENSOR SOURCES</span>
          </div>
          <strong>{sensors.length}</strong>
          <span className="kpi-foot">
            {quality?.sensor_quality
              ? `${quality.sensor_quality.weather_summary.station_count} weather stations logged`
              : "Registered thermal sources"}
          </span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <Clock3 size={16} />
            <span>CHECKPOINTS</span>
          </div>
          <strong>{checkpoints.length}</strong>
          <span className="kpi-foot">
            {integrity
              ? `${integrity.passed}/${integrity.files_checked} output files passed`
              : "Configured cutoff snapshots"}
          </span>
        </article>
      </section>

      <section className="panel spec-strip" aria-label="Simulation grid specifications">
        <div className="spec-item">
          <Grid3x3 size={16} className="spec-icon" aria-hidden="true" />
          <div>
            <span className="spec-label">Spatial Grid</span>
            <strong className="mono">
              {grid ? `${grid.width} × ${grid.height}` : "—"}
            </strong>
            <small>
              {grid ? `${formatNumber(grid.cell_count)} cells total` : "Unavailable"}
            </small>
          </div>
        </div>
        <div className="spec-divider" aria-hidden="true" />
        <div className="spec-item">
          <div>
            <span className="spec-label">Cell Resolution</span>
            <strong className="mono">
              {grid ? `${grid.cell_resolution_m} m` : "—"}
            </strong>
            <small>
              {grid
                ? `${((grid.width * grid.cell_resolution_m) / 1000).toFixed(1)} × ${(
                    (grid.height * grid.cell_resolution_m) /
                    1000
                  ).toFixed(1)} km extent`
                : "Unavailable"}
            </small>
          </div>
        </div>
        <div className="spec-divider" aria-hidden="true" />
        <div className="spec-item">
          <div>
            <span className="spec-label">Simulation Step</span>
            <strong className="mono">
              {simulation ? `${simulation.step_minutes} min` : "—"}
            </strong>
            <small>Discrete benchmark interval</small>
          </div>
        </div>
        <div className="spec-divider" aria-hidden="true" />
        <div className="spec-item">
          <div>
            <span className="spec-label">Evaluation Horizons</span>
            <strong className="mono">
              {simulation
                ? simulation.forecast_horizons_steps.map((s) => `+${s}`).join(" / ") +
                  " steps"
                : "—"}
            </strong>
            <small>
              {simulation
                ? simulation.forecast_horizons_steps
                    .map((s) => `${s * simulation.step_minutes}m`)
                    .join(" & ") + " windows"
                : "Unavailable"}
            </small>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Validation and integrity summary">
        <div className="panel-head">
          <div>
            <span className="eyebrow">QUALITY &amp; INTEGRITY REPORTS</span>
            <h3>Benchmark verification status</h3>
          </div>
          <ShieldCheck size={18} className="tone-forest" aria-hidden="true" />
        </div>

        {!quality ? (
          <EmptyState
            compact
            title="Quality reports unavailable"
            description="Connect to /api/quality to view inspection checks, cleaning totals, and checkpoint integrity status."
          />
        ) : (
          <div className="audit-tiles">
            <div className="audit-tile">
              <span className="audit-tile-label">Dataset Inspection</span>
              <strong className="mono">
                {inspection
                  ? `${inspection.summary.checks_passed} / ${
                      inspection.summary.checks_passed + inspection.summary.checks_failed
                    }`
                  : "—"}
              </strong>
              <span
                className={`inline-status ${
                  inspection && inspection.summary.checks_failed === 0
                    ? "forest"
                    : "terracotta"
                }`}
              >
                {inspection
                  ? `${inspection.summary.errors} errors · ${inspection.summary.warnings} warnings`
                  : "Report missing"}
              </span>
            </div>

            <div className="audit-tile">
              <span className="audit-tile-label">Checkpoint Integrity</span>
              <strong className="mono">
                {integrity ? `${integrity.passed} / ${integrity.files_checked}` : "—"}
              </strong>
              <span
                className={`inline-status ${
                  integrity && integrity.failed === 0 ? "forest" : "terracotta"
                }`}
              >
                {integrity
                  ? `${integrity.failed} failed processed files`
                  : "Report missing"}
              </span>
            </div>

            <div className="audit-tile">
              <span className="audit-tile-label">Reference Validation</span>
              <strong className="mono">
                {refChecksPassed !== null && refChecksTotal !== null
                  ? `${refChecksPassed} / ${refChecksTotal}`
                  : "—"}
              </strong>
              <span className="inline-status amber">
                {totalRefDupRemoved !== null
                  ? `${formatNumber(totalRefDupRemoved)} duplicates cleaned`
                  : "Report missing"}
              </span>
            </div>

            <div className="audit-tile">
              <span className="audit-tile-label">Manifest Missing Values</span>
              <strong className="mono">{formatNumber(totalMissingValues)}</strong>
              <span
                className={`inline-status ${
                  totalMissingValues > 0 ? "terracotta" : "forest"
                }`}
              >
                Across {fileEntries.filter(([, f]) => sumRecordValues(f.missing_values) > 0).length} files
              </span>
            </div>
          </div>
        )}
      </section>

      <section className="split-grid">
        <article className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">BENCHMARK CONFIGURATION</span>
              <h3>Scenario registry</h3>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => onNavigate("scenarios")}
            >
              View details <ArrowRight size={14} />
            </button>
          </div>

          {scenarioEntries.length === 0 ? (
            <EmptyState
              compact
              title="No scenarios registered"
              description="The /api/scenarios endpoint returned an empty catalog."
            />
          ) : (
            <div className="clean-list">
              {scenarioEntries.map(([id, scenario]) => (
                <div className="clean-row" key={id}>
                  <div
                    className={`monogram ${
                      scenario.split === "calibration" ? "amber" : "forest"
                    }`}
                  >
                    {scenario.split.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="clean-row-main">
                    <strong className="mono">{id}</strong>
                    <span>
                      {scenario.split === "calibration"
                        ? "Calibration (truth labels available)"
                        : "Blind evaluation (truth withheld)"}{" "}
                      · Steps {scenario.initial_step}–{scenario.last_truth_step} · Seed{" "}
                      <span className="mono">{scenario.initial_ignition_cell}</span>
                    </span>
                  </div>
                  <span
                    className={`tag ${
                      scenario.split === "calibration" ? "amber" : "forest"
                    }`}
                  >
                    {scenario.split}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">SOURCE DIRECTORY</span>
              <h3>Sensor network</h3>
            </div>
            <button
              type="button"
              className="link-btn"
              onClick={() => onNavigate("sensors")}
            >
              Inspect telemetry <ArrowRight size={14} />
            </button>
          </div>

          {sensors.length === 0 ? (
            <EmptyState
              compact
              title="No sensor sources found"
              description="The /api/sensors endpoint returned no records."
            />
          ) : (
            <div className="clean-list">
              {sensors.map((sensor) => {
                const sq = quality?.sensor_quality?.thermal_sources?.[sensor.source_id];
                return (
                  <div className="clean-row" key={sensor.source_id}>
                    <div className="clean-row-main">
                      <strong className="mono">{sensor.source_id}</strong>
                      <span>{sensor.sensor_type}</span>
                    </div>
                    <div className="clean-row-right">
                      <span className="mono">
                        {sq ? `${formatNumber(sq.total_packets)} pkts` : sensor.thermal_units}
                      </span>
                      <small>{sensor.thermal_units}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">SIMULATION TIMELINE</span>
            <h3>Configured checkpoint preview</h3>
          </div>
          <button
            type="button"
            className="link-btn"
            onClick={() => onNavigate("checkpoints")}
          >
            Open full timeline <ArrowRight size={14} />
          </button>
        </div>

        {checkpoints.length === 0 ? (
          <EmptyState
            compact
            title="No checkpoints configured"
            description="The /api/checkpoints endpoint returned an empty list."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Cutoff Step</th>
                  <th>Simulation Time</th>
                  <th>Horizon 1</th>
                  <th>Horizon 2</th>
                </tr>
              </thead>
              <tbody>
                {checkpoints.slice(0, 5).map((cp, index) => (
                  <tr key={`${cp.scenario_id}-${cp.cutoff_step}-${index}`}>
                    <td className="mono strong-cell">{cp.scenario_id}</td>
                    <td className="mono">{cp.cutoff_step}</td>
                    <td className="mono">{cp.cutoff_minute} min</td>
                    <td className="mono">+{cp.forecast_horizon_steps_1} steps</td>
                    <td className="mono">+{cp.forecast_horizon_steps_2} steps</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {checkpoints.length > 5 && (
              <p className="table-footnote">
                Showing first 5 of {checkpoints.length} configured checkpoints. Open
                Checkpoint Timeline to filter all scenarios and inspect packet audit counts.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
