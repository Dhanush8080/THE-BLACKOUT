import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Info, Layers3 } from "lucide-react";
import { MetricBar, SegmentedBar } from "../components/DataBars";
import { PlotlyChart } from "../components/PlotlyChart";
import { EmptyState } from "../components/StateViews";
import type { DashboardData, SectionId } from "../types/api";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { formatNumber, humanizeKey, sumRecordValues } from "../utils/format";

export interface FocusFilter {
  scenarioId?: string;
  cutoffStep?: number | null;
}

interface ScenariosViewProps {
  data: DashboardData;
  onNavigate?: (section: SectionId, filter?: FocusFilter) => void;
}

export function ScenariosView({ data, onNavigate }: ScenariosViewProps) {
  const { scenarios, quality, checkpoints } = data;
  const scenarioEntries = Object.entries(scenarios);
  const [selectedId, setSelectedId] = useState<string>(
    () => scenarioEntries[0]?.[0] ?? "CAL01",
  );

  const engine = quality?.checkpoint_engine ?? quality?.checkpoint_validation ?? null;
  const cleaning = quality?.checkpoint_cleaning ?? null;
  const integrity = quality?.checkpoint_integrity ?? null;
  const calibration = quality?.calibration_inspection ?? null;
  const refCleaning = quality?.reference_cleaning ?? null;
  const refValidation = quality?.reference_validation ?? null;
  const refAudit = quality?.reference_audit ?? null;
  const resources = quality?.scenario_metadata?.resources?.records ?? [];

  const activeScenarioId =
    scenarios[selectedId] !== undefined
      ? selectedId
      : (scenarioEntries[0]?.[0] ?? "");
  const activeScenarioInfo = scenarios[activeScenarioId];

  // Lookup cleaning row stats by normalized filename
  const cleanByFilename = useMemo(() => {
    const map = new Map<
      string,
      { rows_before: number; rows_after: number; exact_duplicates_removed: number }
    >();
    for (const item of cleaning?.files ?? []) {
      const base = item.file.split(/[/\\]/).pop() ?? item.file;
      map.set(base, item);
    }
    return map;
  }, [cleaning]);

  // Lookup integrity checks by normalized filename
  const integrityByFilename = useMemo(() => {
    const map = new Map<
      string,
      { passed: boolean; duplicate_packet_ids: number; records: number }
    >();
    for (const item of integrity?.results ?? []) {
      const base = item.file.split(/[/\\]/).pop() ?? item.file;
      map.set(base, item);
    }
    return map;
  }, [integrity]);

  // Latest processed checkpoint summary per scenario from checkpoint_engine_report
  const latestByScenario = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<typeof engine>["checkpoints"][number]
    >();
    if (engine?.checkpoints) {
      for (const cp of engine.checkpoints) {
        const existing = map.get(cp.scenario_id);
        if (!existing || cp.cutoff_step > existing.cutoff_step) {
          map.set(cp.scenario_id, cp);
        }
      }
    }
    return map;
  }, [engine]);

  // Plotly grouped comparison of cleaned usable thermal packets across all 3 scenarios
  const scenarioComparisonChart = useMemo(() => {
    if (!engine?.checkpoints || scenarioEntries.length === 0) return [];
    return scenarioEntries.map(([id, info]) => {
      const rows = engine.checkpoints
        .filter((cp) => cp.scenario_id === id)
        .sort((a, b) => a.cutoff_step - b.cutoff_step);
      const isSelected = id === activeScenarioId;
      const baseColor =
        info.split === "calibration"
          ? EDITORIAL_COLORS.amber
          : id === "BLIND01"
            ? EDITORIAL_COLORS.forestMid
            : EDITORIAL_COLORS.terracotta;
      return {
        type: "bar" as const,
        name: `${id} (${info.split})`,
        x: rows.map((r) => `Step ${r.cutoff_step}`),
        y: rows.map((r) => {
          const fname = `${id}_step_${String(r.cutoff_step).padStart(3, "0")}_thermal.csv`;
          return cleanByFilename.get(fname)?.rows_after ?? r.thermal.usable_packets;
        }),
        marker: {
          color: baseColor,
          opacity: isSelected ? 1 : 0.45,
        },
      };
    });
  }, [engine, scenarioEntries, activeScenarioId, cleanByFilename]);

  // Detailed checkpoint rows for selected scenario
  const selectedCheckpointRows = useMemo(() => {
    if (!engine?.checkpoints || !activeScenarioId) return [];
    return engine.checkpoints
      .filter((cp) => cp.scenario_id === activeScenarioId)
      .sort((a, b) => a.cutoff_step - b.cutoff_step)
      .map((cp) => {
        const tName = `${cp.scenario_id}_step_${String(cp.cutoff_step).padStart(3, "0")}_thermal.csv`;
        const wName = `${cp.scenario_id}_step_${String(cp.cutoff_step).padStart(3, "0")}_weather.csv`;
        const tClean = cleanByFilename.get(tName);
        const wClean = cleanByFilename.get(wName);
        const tInt = integrityByFilename.get(tName);
        const wInt = integrityByFilename.get(wName);
        return {
          cp,
          thermalCleaned: tClean?.rows_after ?? null,
          thermalDupsRemoved: tClean?.exact_duplicates_removed ?? null,
          weatherCleaned: wClean?.rows_after ?? null,
          weatherDupsRemoved: wClean?.exact_duplicates_removed ?? null,
          integrityPassed:
            tInt && wInt ? tInt.passed && wInt.passed : null,
          futurePackets:
            cp.thermal.future_event_packets_available +
            cp.weather.future_event_packets_available,
        };
      });
  }, [engine, activeScenarioId, cleanByFilename, integrityByFilename]);

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Select any scenario below to inspect its split role, checkpoint availability,
          deduplication stats, and integrity status.{" "}
          <span className="scope-badge raw">CALIBRATION</span> exposes ground-truth label
          distributions; <span className="scope-badge cleaned">BLIND</span> withholds
          ground truth for unbiased benchmark evaluation.
        </p>
      </section>

      <section className="scenario-card-grid" aria-label="Selectable scenario cards">
        {scenarioEntries.length === 0 ? (
          <div className="panel">
            <EmptyState
              title="No scenario metadata found"
              description="The /api/scenarios endpoint returned an empty catalog."
            />
          </div>
        ) : (
          scenarioEntries.map(([id, info]) => {
            const isCal = info.split === "calibration";
            const isSelected = id === activeScenarioId;
            const latest = latestByScenario.get(id);
            const configuredCount = checkpoints.filter(
              (c) => c.scenario_id === id,
            ).length;

            return (
              <button
                type="button"
                className={`panel scenario-detail-card scenario-select-btn ${
                  isSelected ? "selected" : ""
                }`}
                aria-pressed={isSelected}
                key={id}
                onClick={() => setSelectedId(id)}
              >
                <div className="panel-head compact">
                  <div className="sensor-title-group">
                    <div className={`monogram ${isCal ? "amber" : "forest"}`}>
                      <Layers3 size={15} />
                    </div>
                    <div>
                      <h3 className="mono">{id}</h3>
                      <span className="sensor-type-label">
                        {isCal ? "Calibration split (truth available)" : "Blind split (truth withheld)"}
                      </span>
                    </div>
                  </div>
                  <span className={`tag ${isCal ? "amber" : "forest"}`}>
                    {info.split}
                  </span>
                </div>

                <div className="mini-kpi-grid">
                  <div>
                    <span>Initial step</span>
                    <strong className="mono">{info.initial_step}</strong>
                  </div>
                  <div>
                    <span>Last truth step</span>
                    <strong className="mono">{info.last_truth_step}</strong>
                  </div>
                  <div>
                    <span>Initial cell</span>
                    <strong className="mono">{info.initial_ignition_cell}</strong>
                  </div>
                  <div>
                    <span>Checkpoints</span>
                    <strong className="mono">{configuredCount}</strong>
                  </div>
                </div>

                {latest ? (
                  <div className="scenario-telemetry-box">
                    <div className="subsection-head">
                      <span>Telemetry summary</span>
                      <span className="mono subtle-meta">
                        through step {latest.cutoff_step}
                      </span>
                    </div>
                    <div className="kv-list">
                      <div>
                        <span>Thermal packets (raw total)</span>
                        <strong className="mono">
                          {formatNumber(latest.thermal.total_scenario_packets)}
                        </strong>
                      </div>
                      <div>
                        <span>Weather packets (raw total)</span>
                        <strong className="mono">
                          {formatNumber(latest.weather.total_scenario_packets)}
                        </strong>
                      </div>
                      <div>
                        <span>Unique cells observed</span>
                        <strong className="mono">
                          {formatNumber(latest.thermal.unique_cells_observed)}
                        </strong>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="subtle-meta">
                    Checkpoint engine metrics unavailable for this scenario.
                  </p>
                )}
              </button>
            );
          })
        )}
      </section>

      {activeScenarioInfo && (
        <section className="panel" aria-label={`Explorer for ${activeScenarioId}`}>
          <div className="panel-head">
            <div>
              <span className="eyebrow">
                SCENARIO EXPLORER ·{" "}
                {activeScenarioInfo.split === "calibration"
                  ? "CALIBRATION SPLIT"
                  : "BLIND EVALUATION SPLIT"}
              </span>
              <h3>
                <span className="mono">{activeScenarioId}</span> checkpoint availability
                &amp; quality
              </h3>
            </div>

            {onNavigate && (
              <div className="explorer-actions">
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() =>
                    onNavigate("sensors", { scenarioId: activeScenarioId })
                  }
                >
                  Open in Sensor Intelligence <ArrowRight size={13} />
                </button>
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() =>
                    onNavigate("checkpoints", { scenarioId: activeScenarioId })
                  }
                >
                  Open in Checkpoint Timeline <ArrowRight size={13} />
                </button>
              </div>
            )}
          </div>

          <p className="panel-note">
            {activeScenarioInfo.split === "calibration" ? (
              <>
                <strong>Calibration scenario:</strong> Paired with{" "}
                <span className="mono">calibration_truth.csv</span>
                {calibration
                  ? ` (${formatNumber(calibration.rows)} rows across ${calibration.checkpoint_steps.length} cutoffs)`
                  : ""}{" "}
                for verifying data alignment and label distributions below.
              </>
            ) : (
              <>
                <strong>Blind evaluation scenario:</strong> Ground-truth labels are
                intentionally withheld. Only sensor observations arriving at or before each
                cutoff (<span className="mono">available_step &lt;= cutoff_step</span>) are
                included in processed snapshots.
              </>
            )}
          </p>

          {scenarioComparisonChart.length > 0 && (
            <div className="subpanel spaced-bottom">
              <div className="subsection-head">
                <span>
                  Cleaned usable thermal packets across checkpoints (selected scenario
                  highlighted)
                </span>
                <span className="scope-badge cleaned">PLOTLY</span>
              </div>
              <PlotlyChart
                ariaLabel="Grouped bar chart comparing cleaned usable thermal packets across checkpoints for CAL01, BLIND01, and BLIND02"
                data={scenarioComparisonChart}
                height={250}
                caption="Deduplicated thermal packet volume available at each checkpoint step. Highlighted bars correspond to the selected scenario card above."
                layout={{
                  barmode: "group",
                  yaxis: { title: { text: "Cleaned packets" } },
                  margin: { t: 38, r: 16, b: 42, l: 58 },
                }}
              />
            </div>
          )}

          {selectedCheckpointRows.length === 0 ? (
            <EmptyState
              compact
              title="No checkpoint records available"
              description="Connect to /api/quality to view per-checkpoint availability and integrity rows."
            />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Cutoff Step</th>
                    <th>Time</th>
                    <th>Thermal Pre-clean</th>
                    <th>Thermal Cleaned</th>
                    <th>Thermal Dups Removed</th>
                    <th>Thermal Delayed Excl.</th>
                    <th>Weather Cleaned</th>
                    <th>Future Leakage</th>
                    <th>Integrity</th>
                    {onNavigate && <th>Explore</th>}
                  </tr>
                </thead>
                <tbody>
                  {selectedCheckpointRows.map((row) => (
                    <tr key={row.cp.cutoff_step}>
                      <td className="mono strong-cell">Step {row.cp.cutoff_step}</td>
                      <td className="mono">{row.cp.cutoff_minute} min</td>
                      <td className="mono">
                        {formatNumber(row.cp.thermal.usable_packets)}
                      </td>
                      <td className="mono tone-forest">
                        {formatNumber(row.thermalCleaned)}
                      </td>
                      <td className="mono tone-amber">
                        {formatNumber(row.thermalDupsRemoved)}
                      </td>
                      <td className="mono tone-terracotta">
                        {formatNumber(row.cp.thermal.delayed_packets_excluded)}
                      </td>
                      <td className="mono">{formatNumber(row.weatherCleaned)}</td>
                      <td className="mono tone-forest">{row.futurePackets}</td>
                      <td>
                        {row.integrityPassed === null ? (
                          "—"
                        ) : (
                          <span
                            className={`tag ${
                              row.integrityPassed ? "forest" : "terracotta"
                            }`}
                          >
                            <CheckCircle2 size={11} />{" "}
                            {row.integrityPassed ? "PASS" : "FAIL"}
                          </span>
                        )}
                      </td>
                      {onNavigate && (
                        <td>
                          <button
                            type="button"
                            className="row-inspect-btn"
                            onClick={() =>
                              onNavigate("checkpoints", {
                                scenarioId: activeScenarioId,
                                cutoffStep: row.cp.cutoff_step,
                              })
                            }
                          >
                            Inspect <ArrowRight size={11} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="panel" aria-label="Calibration truth label distributions">
        <div className="panel-head">
          <div>
            <span className="eyebrow">CALIBRATION TRUTH INSPECTION</span>
            <h3>Binary label distributions</h3>
          </div>
          {calibration && (
            <span className="panel-count mono">
              {calibration.scenarios.join(", ")} · {formatNumber(calibration.rows)} rows
            </span>
          )}
        </div>

        {!calibration ? (
          <EmptyState
            compact
            title="Calibration inspection report unavailable"
            description="Connect to /api/quality to view label distributions from calibration_inspection_report.json."
          />
        ) : (
          <>
            <p className="panel-note">
              Observed class balance across{" "}
              <span className="mono">{calibration.checkpoint_steps.join(", ")}</span>{" "}
              checkpoint steps. Exact duplicates:{" "}
              <strong className="mono">{calibration.exact_duplicates}</strong> · Missing
              values:{" "}
              <strong className="mono">
                {sumRecordValues(calibration.missing_values)}
              </strong>
              . Reported for benchmark inspection only — not a predictive forecast.
            </p>

            <div className="label-dist-grid">
              {Object.entries(calibration.label_distributions).map(
                ([labelName, counts]) => {
                  const zeros = counts["0"] ?? 0;
                  const ones = counts["1"] ?? 0;
                  const isBurnable = labelName === "burnable";
                  return (
                    <div className="label-dist-card" key={labelName}>
                      <div className="subsection-head">
                        <strong className="mono">{labelName}</strong>
                        <span className="mono subtle-meta">
                          {formatNumber(zeros + ones)} rows
                        </span>
                      </div>
                      <SegmentedBar
                        segments={[
                          {
                            label: "Class 1",
                            value: ones,
                            tone: isBurnable ? "forest" : "terracotta",
                          },
                          {
                            label: "Class 0",
                            value: zeros,
                            tone: isBurnable ? "amber" : "neutral",
                          },
                        ]}
                      />
                    </div>
                  );
                },
              )}
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Core reference data audit and cleaning">
        <div className="panel-head">
          <div>
            <span className="eyebrow">CORE REFERENCE PIPELINE</span>
            <h3>Cleaning, sentinel audit &amp; validation</h3>
          </div>
        </div>

        {!refCleaning && !refValidation ? (
          <EmptyState
            compact
            title="Reference data reports unavailable"
            description="Connect to /api/quality to view reference cleaning and validation outcomes."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Reference Dataset</th>
                  <th>Original Rows</th>
                  <th>Cleaned Rows</th>
                  <th>Duplicates Removed</th>
                  <th>Remaining Missing</th>
                  <th>Sentinel (-999)</th>
                  <th>Validation Checks</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(refCleaning ?? refValidation ?? {}).map((key) => {
                  const clean = refCleaning?.[key];
                  const val = refValidation?.[key];
                  const audit = refAudit?.[key];
                  const checks = Object.values(val?.checks ?? {});
                  const passed = checks.filter(Boolean).length;
                  const missingTotal = sumRecordValues(
                    clean?.missing_values ?? val?.missing_values,
                  );
                  const sentinelTotal = sumRecordValues(audit?.sentinel_minus_999);
                  const missingCols = Object.entries(
                    clean?.missing_values ?? val?.missing_values ?? {},
                  )
                    .map(([col, cnt]) => `${col}: ${cnt}`)
                    .join(", ");

                  return (
                    <tr key={key}>
                      <td className="strong-cell">{humanizeKey(key)}</td>
                      <td className="mono">
                        {clean ? formatNumber(clean.original_rows) : "—"}
                      </td>
                      <td className="mono">
                        {clean
                          ? formatNumber(clean.cleaned_rows)
                          : val
                            ? formatNumber(val.rows)
                            : "—"}
                      </td>
                      <td className="mono">
                        {clean ? formatNumber(clean.duplicates_removed) : "—"}
                      </td>
                      <td>
                        <span
                          className={`mono ${missingTotal > 0 ? "tone-terracotta" : ""}`}
                        >
                          {formatNumber(missingTotal)}
                        </span>
                        {missingCols && (
                          <span className="cell-subtext mono">{missingCols}</span>
                        )}
                      </td>
                      <td
                        className={`mono ${sentinelTotal > 0 ? "tone-amber" : ""}`}
                      >
                        {audit ? formatNumber(sentinelTotal) : "—"}
                      </td>
                      <td>
                        {val ? (
                          <span
                            className={`tag ${
                              passed === checks.length ? "forest" : "terracotta"
                            }`}
                          >
                            <CheckCircle2 size={12} /> {passed}/{checks.length} passed
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {refAudit?.weather?.speed_units && (
          <div className="reference-extra-note">
            <MetricBar
              label="Raw reference weather speed_unit: km/h"
              value={refAudit.weather.speed_units["km/h"] ?? 0}
              total={sumRecordValues(refAudit.weather.speed_units)}
              tone="amber"
            />
            <MetricBar
              label="Raw reference weather speed_unit: m/s"
              value={refAudit.weather.speed_units["m/s"] ?? 0}
              total={sumRecordValues(refAudit.weather.speed_units)}
              tone="forest"
            />
          </div>
        )}
      </section>

      <section className="panel" aria-label="Static benchmark resource registry">
        <div className="panel-head">
          <div>
            <span className="eyebrow">STATIC INPUT TABLE · RESOURCES.CSV</span>
            <h3>Benchmark unit metadata</h3>
          </div>
          <span className="panel-count mono">{resources.length} UNITS</span>
        </div>

        <div className="disclaimer-inline">
          <Info size={15} aria-hidden="true" />
          <span>
            Displayed strictly as raw synthetic benchmark dataset records from{" "}
            <span className="mono">core_reference/resources.csv</span>. No dispatch or
            containment recommendations are generated.
          </span>
        </div>

        {resources.length === 0 ? (
          <EmptyState
            compact
            title="Resource metadata unavailable"
            description="No resource records were found in scenario_metadata."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Unit ID</th>
                  <th>Start Cell</th>
                  <th>Speed (m/min)</th>
                  <th>Capacity (cells)</th>
                  <th>Cooldown (min)</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((unit) => (
                  <tr key={unit.unit_id}>
                    <td className="mono strong-cell">{unit.unit_id}</td>
                    <td className="mono">{unit.start_cell}</td>
                    <td className="mono">{unit.speed_m_per_min}</td>
                    <td className="mono">{unit.capacity_cells}</td>
                    <td className="mono">{unit.cooldown_min}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
