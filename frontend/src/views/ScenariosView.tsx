import { CheckCircle2, Info, Layers3 } from "lucide-react";
import { MetricBar, SegmentedBar } from "../components/DataBars";
import { EmptyState } from "../components/StateViews";
import type { DashboardData } from "../types/api";
import { formatNumber, humanizeKey, sumRecordValues } from "../utils/format";

interface ScenariosViewProps {
  data: DashboardData;
}

export function ScenariosView({ data }: ScenariosViewProps) {
  const { scenarios, quality, checkpoints } = data;
  const scenarioEntries = Object.entries(scenarios);

  const engine = quality?.checkpoint_engine ?? quality?.checkpoint_validation ?? null;
  const calibration = quality?.calibration_inspection ?? null;
  const refCleaning = quality?.reference_cleaning ?? null;
  const refValidation = quality?.reference_validation ?? null;
  const refAudit = quality?.reference_audit ?? null;
  const resources = quality?.scenario_metadata?.resources?.records ?? [];

  // Latest processed checkpoint summary per scenario from checkpoint_engine_report
  const latestByScenario = new Map<
    string,
    NonNullable<typeof engine>["checkpoints"][number]
  >();
  if (engine?.checkpoints) {
    for (const cp of engine.checkpoints) {
      const existing = latestByScenario.get(cp.scenario_id);
      if (!existing || cp.cutoff_step > existing.cutoff_step) {
        latestByScenario.set(cp.scenario_id, cp);
      }
    }
  }

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Calibration and blind benchmark scenario configurations, ground-truth label
          distributions (for <span className="mono">CAL01</span> inspection only),
          reference dataset cleaning audits, and static unit metadata.
        </p>
      </section>

      <section className="scenario-card-grid" aria-label="Scenario configurations">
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
            const latest = latestByScenario.get(id);
            const configuredCount = checkpoints.filter(
              (c) => c.scenario_id === id,
            ).length;

            return (
              <article className="panel scenario-detail-card" key={id}>
                <div className="panel-head compact">
                  <div className="sensor-title-group">
                    <div className={`monogram ${isCal ? "amber" : "forest"}`}>
                      <Layers3 size={15} />
                    </div>
                    <div>
                      <h3 className="mono">{id}</h3>
                      <span className="sensor-type-label">
                        {isCal ? "Calibration split" : "Blind evaluation split"}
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
                      <span>Telemetry totals</span>
                      <span className="mono subtle-meta">
                        through step {latest.cutoff_step}
                      </span>
                    </div>
                    <div className="kv-list">
                      <div>
                        <span>Thermal packets (total)</span>
                        <strong className="mono">
                          {formatNumber(latest.thermal.total_scenario_packets)}
                        </strong>
                      </div>
                      <div>
                        <span>Usable thermal at step {latest.cutoff_step}</span>
                        <strong className="mono">
                          {formatNumber(latest.thermal.usable_packets)}
                        </strong>
                      </div>
                      <div>
                        <span>Weather packets (total)</span>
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
              </article>
            );
          })
        )}
      </section>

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
