import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Filter,
  RefreshCw,
} from "lucide-react";
import { fetchAvailabilityAnalytics } from "../api/client";
import { MetricBar } from "../components/DataBars";
import { PlotlyChart } from "../components/PlotlyChart";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { EmptyState } from "../components/StateViews";
import type { AvailabilityAnalyticsResponse, DashboardData } from "../types/api";
import { formatNumber } from "../utils/format";

interface CheckpointsViewProps {
  data: DashboardData;
  initialScenario?: string;
  initialCutoff?: number | null;
}

export function CheckpointsView({
  data,
  initialScenario = "ALL",
  initialCutoff = null,
}: CheckpointsViewProps) {
  const { checkpoints, scenarios, sensors, status, quality } = data;

  const [selectedScenario, setSelectedScenario] = useState<string>(
    initialScenario || "ALL",
  );
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  // Stage 4 Packet Availability filters
  const [avDataset, setAvDataset] = useState<"thermal" | "weather">("thermal");
  const [avSource, setAvSource] = useState<string>("");
  const [avCutoff, setAvCutoff] = useState<string>(
    initialCutoff !== null ? String(initialCutoff) : "",
  );
  const [availability, setAvailability] =
    useState<AvailabilityAnalyticsResponse | null>(null);
  const [avLoading, setAvLoading] = useState(true);
  const [avError, setAvError] = useState<string | null>(null);

  const engine = quality?.checkpoint_engine ?? quality?.checkpoint_validation ?? null;
  const integrity = quality?.checkpoint_integrity ?? null;
  const cleaning = quality?.checkpoint_cleaning ?? null;

  const scenarioIds = useMemo(() => {
    const ids = new Set<string>(Object.keys(scenarios));
    checkpoints.forEach((c) => ids.add(c.scenario_id));
    return Array.from(ids);
  }, [scenarios, checkpoints]);

  const cutoffOptions = useMemo(
    () =>
      Array.from(new Set(checkpoints.map((c) => c.cutoff_step))).sort((a, b) => a - b),
    [checkpoints],
  );

  const avScenarioParam = selectedScenario === "ALL" ? null : selectedScenario;
  const avCutoffParam = avCutoff ? Number(avCutoff) : null;
  const avSourceParam = avDataset === "thermal" && avSource ? avSource : null;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setAvLoading(true);
      try {
        const res = await fetchAvailabilityAnalytics(
          {
            dataset: avDataset,
            scenario_id: avScenarioParam,
            source_id: avSourceParam,
            cutoff_step: avCutoffParam,
          },
          controller.signal,
        );
        setAvailability(res);
        setAvError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAvError(
          err instanceof Error
            ? err.message
            : "Unable to load packet availability analytics.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setAvLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [avDataset, avScenarioParam, avSourceParam, avCutoffParam]);

  const retryAvailability = useCallback(async () => {
    setAvLoading(true);
    setAvError(null);
    try {
      const res = await fetchAvailabilityAnalytics({
        dataset: avDataset,
        scenario_id: avScenarioParam,
        source_id: avSourceParam,
        cutoff_step: avCutoffParam,
      });
      setAvailability(res);
    } catch (err) {
      setAvError(
        err instanceof Error
          ? err.message
          : "Unable to load packet availability analytics.",
      );
    } finally {
      setAvLoading(false);
    }
  }, [avDataset, avScenarioParam, avSourceParam, avCutoffParam]);

  const filteredCheckpoints = useMemo(() => {
    if (selectedScenario === "ALL") return checkpoints;
    return checkpoints.filter((c) => c.scenario_id === selectedScenario);
  }, [checkpoints, selectedScenario]);

  const engineLookup = useMemo(() => {
    const map = new Map<string, NonNullable<typeof engine>["checkpoints"][number]>();
    for (const item of engine?.checkpoints ?? []) {
      map.set(`${item.scenario_id}-${item.cutoff_step}`, item);
    }
    return map;
  }, [engine]);

  const stepMinutes = status.simulation?.step_minutes ?? 10;
  const maxStep = useMemo(() => {
    const vals = Object.values(scenarios).map((s) => s.last_truth_step);
    return vals.length > 0 ? Math.max(...vals) : 72;
  }, [scenarios]);

  const uniqueCutoffs = useMemo(() => {
    const map = new Map<number, { h1: number; h2: number; minute: number }>();
    for (const cp of filteredCheckpoints) {
      if (!map.has(cp.cutoff_step)) {
        map.set(cp.cutoff_step, {
          h1: cp.forecast_horizon_steps_1,
          h2: cp.forecast_horizon_steps_2,
          minute: cp.cutoff_minute,
        });
      }
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [filteredCheckpoints]);

  // Plotly: event_step vs available_step
  const stepSeriesData = useMemo(() => {
    if (!availability) return [];
    const ev = availability.event_step_counts;
    const av = availability.available_step_counts;
    if (ev.length === 0 && av.length === 0) return [];
    return [
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "By event_step",
        x: ev.map((p) => p.step),
        y: ev.map((p) => p.count),
        line: { color: EDITORIAL_COLORS.forestMid, width: 2 },
      },
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "By available_step",
        x: av.map((p) => p.step),
        y: av.map((p) => p.count),
        line: { color: EDITORIAL_COLORS.terracotta, width: 2 },
      },
    ];
  }, [availability]);

  // Plotly: arrival delay histogram
  const delayHistogramData = useMemo(() => {
    if (!availability || availability.delay_histogram.length === 0) return [];
    return [
      {
        type: "bar" as const,
        name: "Packet count",
        x: availability.delay_histogram.map((p) => `+${p.step}`),
        y: availability.delay_histogram.map((p) => p.count),
        marker: { color: EDITORIAL_COLORS.amber },
      },
    ];
  }, [availability]);

  // Plotly: pre-clean vs cleaned available packets per checkpoint
  const checkpointComparisonData = useMemo(() => {
    if (!availability || availability.checkpoint_series.length === 0) return [];
    const byStep = new Map<
      number,
      { preClean: number; cleaned: number; delayed: number }
    >();
    for (const row of availability.checkpoint_series) {
      const cur = byStep.get(row.cutoff_step) ?? {
        preClean: 0,
        cleaned: 0,
        delayed: 0,
      };
      cur.preClean += row.pre_clean_usable_packets;
      cur.cleaned += row.cleaned_usable_packets;
      cur.delayed += row.delayed_packets_excluded;
      byStep.set(row.cutoff_step, cur);
    }
    const ordered = Array.from(byStep.entries()).sort(([a], [b]) => a - b);
    const xLabels = ordered.map(([step]) => `Step ${step}`);
    return [
      {
        type: "bar" as const,
        name: "Pre-clean usable",
        x: xLabels,
        y: ordered.map(([, v]) => v.preClean),
        marker: { color: EDITORIAL_COLORS.neutral },
      },
      {
        type: "bar" as const,
        name: "Cleaned usable",
        x: xLabels,
        y: ordered.map(([, v]) => v.cleaned),
        marker: { color: EDITORIAL_COLORS.forestMid },
      },
      {
        type: "bar" as const,
        name: "Delayed excluded",
        x: xLabels,
        y: ordered.map(([, v]) => v.delayed),
        marker: { color: EDITORIAL_COLORS.terracotta },
      },
    ];
  }, [availability]);

  const delayStats = availability?.delay_stats;

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Configured evaluation cutoffs and packet availability analysis enforcing{" "}
          <span className="mono">{engine?.filter_rule ?? "available_step <= cutoff_step"}</span>{" "}
          at {stepMinutes}-minute intervals.
        </p>
      </section>

      <section className="panel" aria-label="Checkpoint audit summary">
        <div className="audit-tiles">
          <div className="audit-tile">
            <span className="audit-tile-label">Configured Cutoffs</span>
            <strong className="mono">{checkpoints.length}</strong>
            <span className="inline-status forest">
              {scenarioIds.length} scenarios · {stepMinutes}-min step
            </span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Processed File Integrity</span>
            <strong className="mono">
              {integrity ? `${integrity.passed} / ${integrity.files_checked}` : "—"}
            </strong>
            <span
              className={`inline-status ${
                integrity && integrity.failed === 0 ? "forest" : "terracotta"
              }`}
            >
              {integrity
                ? `${integrity.failed} failed checks`
                : "Integrity report missing"}
            </span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Duplicate Cleaning</span>
            <strong className="mono">
              {cleaning ? formatNumber(cleaning.total_duplicates_removed) : "—"}
            </strong>
            <span className="inline-status amber">
              {cleaning
                ? `${formatNumber(cleaning.total_rows_before)} → ${formatNumber(
                    cleaning.total_rows_after,
                  )} rows`
                : "Cleaning report missing"}
            </span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Future Leakage Check</span>
            <strong className="mono">
              {engine
                ? engine.checkpoints.reduce(
                    (acc, cp) =>
                      acc +
                      cp.thermal.future_event_packets_available +
                      cp.weather.future_event_packets_available,
                    0,
                  )
                : "—"}
            </strong>
            <span className="inline-status forest">
              Future event packets available
            </span>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Horizontal simulation timeline">
        <div className="panel-head">
          <div>
            <span className="eyebrow">SIMULATION HORIZON TRACK</span>
            <h3>Cutoff schedule (steps 0–{maxStep})</h3>
          </div>

          <div className="filter-pills" role="group" aria-label="Filter by scenario">
            <Filter size={14} className="filter-icon" aria-hidden="true" />
            <button
              type="button"
              className={`pill-btn ${selectedScenario === "ALL" ? "active" : ""}`}
              onClick={() => setSelectedScenario("ALL")}
            >
              All ({checkpoints.length})
            </button>
            {scenarioIds.map((id) => (
              <button
                key={id}
                type="button"
                className={`pill-btn mono ${selectedScenario === id ? "active" : ""}`}
                onClick={() => setSelectedScenario(id)}
              >
                {id}
              </button>
            ))}
          </div>
        </div>

        {uniqueCutoffs.length === 0 ? (
          <EmptyState
            compact
            title="No cutoffs match this filter"
            description="Select another scenario or verify /api/checkpoints."
          />
        ) : (
          <div className="timeline-track-container">
            <div className="timeline-axis-labels mono">
              <span>Step 0 (0m)</span>
              <span>
                Step {Math.round(maxStep / 2)} ({Math.round(maxStep / 2) * stepMinutes}m)
              </span>
              <span>
                Step {maxStep} ({maxStep * stepMinutes}m)
              </span>
            </div>

            <div className="timeline-rail" role="img" aria-label="Checkpoint cutoff timeline">
              {uniqueCutoffs.map(([step, meta]) => {
                const leftPct = (step / maxStep) * 100;
                const h1Pct = (meta.h1 / maxStep) * 100;
                const h2Pct = (meta.h2 / maxStep) * 100;
                return (
                  <div key={step}>
                    <div
                      className="timeline-horizon h2"
                      style={{ left: `${leftPct}%`, width: `${h2Pct}%` }}
                      title={`Step ${step}: +${meta.h2} step horizon`}
                    />
                    <div
                      className="timeline-horizon h1"
                      style={{ left: `${leftPct}%`, width: `${h1Pct}%` }}
                      title={`Step ${step}: +${meta.h1} step horizon`}
                    />
                    <div
                      className="timeline-marker"
                      style={{ left: `${leftPct}%` }}
                      title={`Cutoff step ${step} (${meta.minute} min)`}
                    >
                      <span className="timeline-dot" />
                      <span className="timeline-label mono">
                        S{step}
                        <small>{meta.minute}m</small>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="timeline-legend">
              <span>
                <i className="swatch forest" /> Cutoff step
              </span>
              <span>
                <i className="swatch amber" /> Horizon 1 window
              </span>
              <span>
                <i className="swatch terracotta" /> Horizon 2 window
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Stage 4: Packet Availability Analysis */}
      <section className="panel" aria-label="Packet availability analysis">
        <div className="panel-head">
          <div>
            <span className="eyebrow">STAGE 4 · PACKET AVAILABILITY ANALYSIS</span>
            <h3>Event vs. arrival step &amp; delay statistics</h3>
          </div>
          <div className="filter-bar-status">
            {avLoading && <RefreshCw size={14} className="spin" aria-label="Loading" />}
            {availability && (
              <span
                className={`scope-badge ${
                  availability.dataset_scope === "cleaned_checkpoint" ? "cleaned" : "raw"
                }`}
              >
                {availability.dataset_scope === "cleaned_checkpoint"
                  ? `CLEANED ≤ S${availability.filters.cutoff_step}`
                  : "RAW STREAM"}
              </span>
            )}
          </div>
        </div>

        <div className="filter-bar spaced-bottom">
          <div className="filter-pills" role="group" aria-label="Dataset stream">
            <button
              type="button"
              className={`pill-btn ${avDataset === "thermal" ? "active" : ""}`}
              onClick={() => setAvDataset("thermal")}
            >
              Thermal
            </button>
            <button
              type="button"
              className={`pill-btn ${avDataset === "weather" ? "active" : ""}`}
              onClick={() => setAvDataset("weather")}
            >
              Weather
            </button>
          </div>

          {avDataset === "thermal" && (
            <label className="select-label">
              <span>Sensor source</span>
              <select
                className="select-input"
                value={avSource}
                onChange={(e) => setAvSource(e.target.value)}
              >
                <option value="">All sources</option>
                {sensors.map((s) => (
                  <option key={s.source_id} value={s.source_id}>
                    {s.source_id}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="select-label">
            <span>Cutoff filter</span>
            <select
              className="select-input"
              value={avCutoff}
              onChange={(e) => setAvCutoff(e.target.value)}
            >
              <option value="">Full stream (no cutoff)</option>
              {cutoffOptions.map((step) => (
                <option key={step} value={step}>
                  available_step ≤ {step}
                </option>
              ))}
            </select>
          </label>

          {(avSource || avCutoff) && (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => {
                setAvSource("");
                setAvCutoff("");
              }}
            >
              Reset
            </button>
          )}
        </div>

        {avError && (
          <div className="inline-error-panel compact" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              <strong>Could not load availability analytics</strong>
              <p>{avError}</p>
            </div>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => void retryAvailability()}
            >
              Retry
            </button>
          </div>
        )}

        {availability && (
          <>
            <div className="stats-strip spaced-bottom">
              <div>
                <span>Returned packets</span>
                <strong className="mono">{formatNumber(availability.total_packets)}</strong>
              </div>
              <div>
                <span>Delayed excluded</span>
                <strong className="mono tone-amber">
                  {formatNumber(availability.delayed_packets_excluded)}
                </strong>
              </div>
              <div>
                <span>Future excluded</span>
                <strong className="mono tone-terracotta">
                  {formatNumber(availability.future_event_packets_excluded)}
                </strong>
              </div>
              <div>
                <span>Delay min / p25 / med</span>
                <strong className="mono">
                  {delayStats?.min ?? "—"} / {delayStats?.p25 ?? "—"} /{" "}
                  {delayStats?.median ?? "—"}
                </strong>
              </div>
              <div>
                <span>Delay mean / std</span>
                <strong className="mono">
                  {delayStats?.mean ?? "—"} / {delayStats?.std ?? "—"}
                </strong>
              </div>
              <div>
                <span>Delay p75 / p90 / max</span>
                <strong className="mono">
                  {delayStats?.p75 ?? "—"} / {delayStats?.p90 ?? "—"} /{" "}
                  {delayStats?.max ?? "—"}
                </strong>
              </div>
            </div>

            <div className="split-grid spaced-bottom">
              <div className="subpanel">
                <div className="subsection-head">
                  <span>Packet counts by event_step vs. available_step</span>
                  <span className="mono subtle-meta">
                    max avail: {availability.max_available_step ?? "—"}
                  </span>
                </div>
                <PlotlyChart
                  ariaLabel="Line chart comparing packet counts by event_step and available_step"
                  data={stepSeriesData}
                  height={255}
                  caption="Green shows when observations occurred (event_step); terracotta shows when they arrived (available_step). Packets right of the dashed cutoff are strictly excluded."
                  layout={{
                    xaxis: { title: { text: "Simulation step" } },
                    yaxis: { title: { text: "Packets" } },
                    shapes:
                      avCutoffParam !== null
                        ? [
                            {
                              type: "line",
                              x0: avCutoffParam,
                              x1: avCutoffParam,
                              y0: 0,
                              y1: 1,
                              yref: "paper",
                              line: {
                                color: EDITORIAL_COLORS.terracotta,
                                width: 1.5,
                                dash: "dash",
                              },
                            },
                          ]
                        : [],
                    annotations:
                      avCutoffParam !== null
                        ? [
                            {
                              x: avCutoffParam,
                              y: 1,
                              yref: "paper",
                              yanchor: "bottom",
                              text: `Cutoff S${avCutoffParam}`,
                              showarrow: false,
                              font: {
                                size: 10,
                                family: "Cascadia Mono, Consolas, monospace",
                                color: EDITORIAL_COLORS.terracotta,
                              },
                            },
                          ]
                        : [],
                    margin: { t: 40, r: 16, b: 46, l: 54 },
                  }}
                />
              </div>

              <div className="subpanel">
                <div className="subsection-head">
                  <span>Arrival delay distribution (steps)</span>
                  <span className="mono subtle-meta">
                    available_step − event_step
                  </span>
                </div>
                <PlotlyChart
                  ariaLabel="Bar chart of packet arrival delay histogram"
                  data={delayHistogramData}
                  height={255}
                  caption="Integer transmission latency measured in 10-minute simulation steps between observation and packet arrival."
                  layout={{
                    showlegend: false,
                    xaxis: { title: { text: "Delay (steps)" } },
                    yaxis: { title: { text: "Packets" } },
                    margin: { t: 28, r: 16, b: 46, l: 54 },
                  }}
                />
              </div>
            </div>

            <div className="subpanel">
              <div className="subsection-head">
                <span>
                  Packets available per checkpoint (pre-clean vs. cleaned vs. delayed excluded)
                </span>
                <span className="mono subtle-meta">
                  {selectedScenario === "ALL" ? "All scenarios summed" : selectedScenario}
                </span>
              </div>
              <PlotlyChart
                ariaLabel="Grouped bar chart comparing pre-clean usable packets, cleaned usable packets, and delayed excluded packets at each checkpoint"
                data={checkpointComparisonData}
                height={255}
                caption="Contrasts pre-cleaning engine counts (neutral), deduplicated checkpoint CSV counts (forest green), and packets excluded for arriving after each cutoff (terracotta)."
                layout={{
                  barmode: "group",
                  yaxis: { title: { text: "Packets" } },
                  margin: { t: 38, r: 16, b: 42, l: 58 },
                }}
              />
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-label="Checkpoint schedule table">
        <div className="panel-head">
          <div>
            <span className="eyebrow">DETAILED SCHEDULE &amp; PACKET FILTERING</span>
            <h3>Checkpoint records ({filteredCheckpoints.length})</h3>
          </div>
          <span className="subtle-meta">
            <Clock3 size={13} aria-hidden="true" /> Click a row to inspect source distribution
          </span>
        </div>

        {filteredCheckpoints.length === 0 ? (
          <EmptyState
            compact
            title="No checkpoints found"
            description="No rows matched the current scenario filter."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 32 }} aria-label="Expand" />
                  <th>Scenario</th>
                  <th>Step</th>
                  <th>Time</th>
                  <th>Horizon 1</th>
                  <th>Horizon 2</th>
                  <th>Usable Thermal (Pre-clean)</th>
                  <th>Delayed Excl.</th>
                  <th>Cells Observed</th>
                  <th>Weather Usable (Pre-clean)</th>
                </tr>
              </thead>
              <tbody>
                {filteredCheckpoints.map((cp, index) => {
                  const rowKey = `${cp.scenario_id}-${cp.cutoff_step}-${index}`;
                  const detail = engineLookup.get(`${cp.scenario_id}-${cp.cutoff_step}`);
                  const isExpanded = expandedKey === rowKey;

                  return (
                    <Fragment key={rowKey}>
                      <tr
                        className={`expandable-row ${isExpanded ? "expanded" : ""}`}
                        onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
                      >
                        <td className="expand-cell">
                          {detail ? (
                            isExpanded ? (
                              <ChevronDown size={15} />
                            ) : (
                              <ChevronRight size={15} />
                            )
                          ) : null}
                        </td>
                        <td className="mono strong-cell">{cp.scenario_id}</td>
                        <td className="mono">{cp.cutoff_step}</td>
                        <td className="mono">{cp.cutoff_minute} min</td>
                        <td className="mono">
                          +{cp.forecast_horizon_steps_1} (
                          {cp.forecast_horizon_steps_1 * stepMinutes}m)
                        </td>
                        <td className="mono">
                          +{cp.forecast_horizon_steps_2} (
                          {cp.forecast_horizon_steps_2 * stepMinutes}m)
                        </td>
                        <td className="mono">
                          {detail ? formatNumber(detail.thermal.usable_packets) : "—"}
                        </td>
                        <td className="mono tone-amber">
                          {detail
                            ? formatNumber(detail.thermal.delayed_packets_excluded)
                            : "—"}
                        </td>
                        <td className="mono">
                          {detail
                            ? formatNumber(detail.thermal.unique_cells_observed)
                            : "—"}
                        </td>
                        <td className="mono">
                          {detail ? formatNumber(detail.weather.usable_packets) : "—"}
                        </td>
                      </tr>

                      {isExpanded && detail && (
                        <tr className="expanded-detail-row">
                          <td colSpan={10}>
                            <div className="checkpoint-detail-panel">
                              <div>
                                <span className="eyebrow">
                                  THERMAL SOURCE BREAKDOWN (PRE-CLEAN ENGINE REPORT)
                                </span>
                                <div className="source-bars-grid">
                                  {Object.entries(detail.thermal.source_distribution).map(
                                    ([src, count]) => (
                                      <MetricBar
                                        key={src}
                                        label={src}
                                        monoLabel
                                        value={count}
                                        total={detail.thermal.usable_packets}
                                        tone={
                                          src === "GROUND_A"
                                            ? "forest"
                                            : src === "SAT_A"
                                              ? "amber"
                                              : "terracotta"
                                        }
                                      />
                                    ),
                                  )}
                                </div>
                              </div>

                              <div className="detail-side-meta">
                                <span className="eyebrow">VERIFIED SNAPSHOT</span>
                                <div className="kv-list">
                                  <div>
                                    <span>Filter rule</span>
                                    <span className="mono">{detail.filter_rule}</span>
                                  </div>
                                  <div>
                                    <span>Future event packets</span>
                                    <span className="mono tone-forest">
                                      <CheckCircle2 size={12} />{" "}
                                      {detail.thermal.future_event_packets_available}{" "}
                                      thermal /{" "}
                                      {detail.weather.future_event_packets_available}{" "}
                                      weather
                                    </span>
                                  </div>
                                  <div>
                                    <span>Weather delayed excl.</span>
                                    <span className="mono">
                                      {detail.weather.delayed_packets_excluded}
                                    </span>
                                  </div>
                                  <div>
                                    <span>Weather stations</span>
                                    <span className="mono">
                                      {detail.weather.unique_stations}
                                    </span>
                                  </div>
                                </div>
                                <div className="output-paths mono">
                                  <div>{detail.outputs.thermal_file}</div>
                                  <div>{detail.outputs.weather_file}</div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
