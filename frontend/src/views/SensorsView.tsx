import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Filter, Radio, RefreshCw, Search, Wind } from "lucide-react";
import { fetchSensorAnalytics } from "../api/client";
import { SegmentedBar } from "../components/DataBars";
import { PlotlyChart } from "../components/PlotlyChart";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { EmptyState } from "../components/StateViews";
import type { DashboardData, SensorAnalyticsResponse } from "../types/api";
import { formatNumber, formatPercent, sumRecordValues } from "../utils/format";

interface SensorsViewProps {
  data: DashboardData;
  initialScenario?: string;
  initialCutoff?: number | null;
}

export function SensorsView({
  data,
  initialScenario = "",
  initialCutoff = null,
}: SensorsViewProps) {
  const { sensors, scenarios, checkpoints, status, quality } = data;

  const [scenarioFilter, setScenarioFilter] = useState<string>(initialScenario);
  const [sourceFilter, setSourceFilter] = useState<string>("");
  const [cutoffFilter, setCutoffFilter] = useState<string>(
    initialCutoff !== null ? String(initialCutoff) : "",
  );

  const [analytics, setAnalytics] = useState<SensorAnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [stationQuery, setStationQuery] = useState("");
  const [showAllStations, setShowAllStations] = useState(false);

  const scenarioOptions = useMemo(() => Object.keys(scenarios), [scenarios]);
  const sourceOptions = useMemo(() => sensors.map((s) => s.source_id), [sensors]);
  const cutoffOptions = useMemo(
    () =>
      Array.from(new Set(checkpoints.map((c) => c.cutoff_step))).sort((a, b) => a - b),
    [checkpoints],
  );

  const parsedCutoff = cutoffFilter ? Number(cutoffFilter) : null;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setAnalyticsLoading(true);
      try {
        const res = await fetchSensorAnalytics(
          {
            scenario_id: scenarioFilter || null,
            source_id: sourceFilter || null,
            cutoff_step: parsedCutoff,
          },
          controller.signal,
        );
        setAnalytics(res);
        setAnalyticsError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAnalyticsError(
          err instanceof Error
            ? err.message
            : "Unable to load filtered sensor analytics.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setAnalyticsLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [scenarioFilter, sourceFilter, parsedCutoff]);

  const handleRetryAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const res = await fetchSensorAnalytics({
        scenario_id: scenarioFilter || null,
        source_id: sourceFilter || null,
        cutoff_step: parsedCutoff,
      });
      setAnalytics(res);
    } catch (err) {
      setAnalyticsError(
        err instanceof Error
          ? err.message
          : "Unable to load filtered sensor analytics.",
      );
    } finally {
      setAnalyticsLoading(false);
    }
  }, [scenarioFilter, sourceFilter, parsedCutoff]);

  const clearFilters = () => {
    setScenarioFilter("");
    setSourceFilter("");
    setCutoffFilter("");
  };

  const hasActiveFilters = Boolean(scenarioFilter || sourceFilter || cutoffFilter);
  const gridCells = analytics?.grid_cell_count ?? status.grid?.cell_count ?? 4096;

  // Plotly comparison: Packet counts by sensor source (valid vs missing vs -999 sentinel)
  const packetComparisonData = useMemo(() => {
    const items = analytics?.sources ?? [];
    if (items.length === 0) return [];
    const labels = items.map((s) => s.source_id);
    return [
      {
        type: "bar" as const,
        name: "Non-null non-sentinel",
        x: labels,
        y: items.map((s) =>
          Math.max(0, s.total_packets - s.missing_thermal_values - s.sentinel_minus_999),
        ),
        marker: { color: EDITORIAL_COLORS.forestMid },
      },
      {
        type: "bar" as const,
        name: "Missing (null)",
        x: labels,
        y: items.map((s) => s.missing_thermal_values),
        marker: { color: EDITORIAL_COLORS.amber },
      },
      {
        type: "bar" as const,
        name: "Sentinel (-999)",
        x: labels,
        y: items.map((s) => s.sentinel_minus_999),
        marker: { color: EDITORIAL_COLORS.terracotta },
      },
    ];
  }, [analytics]);

  // Plotly comparison: Unique cells observed vs total grid cells
  const uniqueCellsChartData = useMemo(() => {
    const items = analytics?.sources ?? [];
    if (items.length === 0) return [];
    return [
      {
        type: "bar" as const,
        name: "Unique cells observed",
        x: items.map((s) => s.source_id),
        y: items.map((s) => s.unique_cells),
        text: items.map((s) =>
          `${formatNumber(s.unique_cells)} (${formatPercent(s.unique_cells, gridCells, 0)})`,
        ),
        textposition: "outside" as const,
        cliponaxis: false,
        marker: {
          color: items.map((_, i) =>
            [
              EDITORIAL_COLORS.forest,
              EDITORIAL_COLORS.forestLight,
              EDITORIAL_COLORS.amber,
              EDITORIAL_COLORS.terracotta,
            ][i % 4],
          ),
        },
      },
    ];
  }, [analytics, gridCells]);

  // Plotly comparison: Quality hint bins grouped by sensor source
  const qualityHintChartData = useMemo(() => {
    const items = analytics?.sources ?? [];
    if (items.length === 0) return [];
    const palette = [
      EDITORIAL_COLORS.forest,
      EDITORIAL_COLORS.forestLight,
      EDITORIAL_COLORS.amber,
      EDITORIAL_COLORS.terracotta,
    ];
    return items.map((s, idx) => {
      const entries = Object.entries(s.quality_hint_summary.bins);
      return {
        type: "bar" as const,
        name: s.source_id,
        x: entries.map(([label]) => label),
        y: entries.map(([, val]) => val),
        marker: { color: palette[idx % palette.length] },
      };
    });
  }, [analytics]);

  const sensorQuality = quality?.sensor_quality ?? null;
  const weatherStations = useMemo(() => {
    const map = sensorQuality?.weather_stations ?? {};
    const entries = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
    const q = stationQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(([id]) => id.toLowerCase().includes(q));
  }, [sensorQuality, stationQuery]);

  const visibleStations =
    showAllStations || stationQuery.trim().length > 0
      ? weatherStations
      : weatherStations.slice(0, 12);

  const weatherSummary = sensorQuality?.weather_summary;
  const totalWeatherMissing = weatherSummary
    ? sumRecordValues(weatherSummary.missing_values)
    : 0;

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Filterable sensor telemetry analytics comparing packet volume, spatial cell
          coverage, measurement units, sentinel <span className="mono">-999</span> counts,
          and quality-hint distributions across all registered benchmark sources.
        </p>
      </section>

      <section className="panel filter-panel" aria-label="Sensor analytics filters">
        <div className="filter-bar">
          <div className="filter-bar-title">
            <Filter size={15} aria-hidden="true" />
            <span>Filters</span>
          </div>

          <label className="select-label">
            <span>Scenario</span>
            <select
              className="select-input"
              value={scenarioFilter}
              onChange={(e) => setScenarioFilter(e.target.value)}
            >
              <option value="">All scenarios</option>
              {scenarioOptions.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>

          <label className="select-label">
            <span>Sensor source</span>
            <select
              className="select-input"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="">All sources</option>
              {sourceOptions.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </label>

          <label className="select-label">
            <span>Checkpoint cutoff</span>
            <select
              className="select-input"
              value={cutoffFilter}
              onChange={(e) => setCutoffFilter(e.target.value)}
            >
              <option value="">None (raw stream)</option>
              {cutoffOptions.map((step) => (
                <option key={step} value={step}>
                  ≤ Step {step} ({step * (status.simulation?.step_minutes ?? 10)} min)
                </option>
              ))}
            </select>
          </label>

          {hasActiveFilters && (
            <button type="button" className="btn-ghost-sm" onClick={clearFilters}>
              Clear filters
            </button>
          )}

          <div className="filter-bar-status">
            {analyticsLoading && <RefreshCw size={14} className="spin" aria-label="Loading" />}
            {analytics && (
              <span
                className={`scope-badge ${
                  analytics.dataset_scope === "cleaned_checkpoint" ? "cleaned" : "raw"
                }`}
              >
                {analytics.dataset_scope === "cleaned_checkpoint"
                  ? `CLEANED CHECKPOINT ≤ S${analytics.filters.cutoff_step}`
                  : "RAW STREAM"}
              </span>
            )}
          </div>
        </div>
      </section>

      {analyticsError && (
        <div className="panel inline-error-panel" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <strong>Failed to load filtered sensor analytics</strong>
            <p>{analyticsError}</p>
          </div>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => void handleRetryAnalytics()}
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {analytics && (
        <>
          <section className="metrics-grid" aria-label="Filtered sensor KPIs">
            <article className="kpi-card">
              <div className="kpi-head">
                <Radio size={15} />
                <span>THERMAL PACKETS</span>
              </div>
              <strong>{formatNumber(analytics.total_thermal_packets)}</strong>
              <span className="kpi-foot">{analytics.filter_rule}</span>
            </article>
            <article className="kpi-card">
              <div className="kpi-head">
                <span>UNIQUE CELLS</span>
              </div>
              <strong>{formatNumber(analytics.total_unique_cells_observed)}</strong>
              <span className="kpi-foot">
                {formatPercent(analytics.total_unique_cells_observed, gridCells)} of{" "}
                {formatNumber(gridCells)} grid cells
              </span>
            </article>
            <article className="kpi-card">
              <div className="kpi-head">
                <Wind size={15} />
                <span>WEATHER PACKETS</span>
              </div>
              <strong>{formatNumber(analytics.weather_summary.total_packets)}</strong>
              <span className="kpi-foot">
                {analytics.weather_summary.station_count} stations · avg delay{" "}
                {analytics.weather_summary.arrival_delay_stats.mean ?? "—"} steps
              </span>
            </article>
            <article className="kpi-card">
              <div className="kpi-head">
                <span>ACTIVE SOURCES</span>
              </div>
              <strong>{analytics.sources.length}</strong>
              <span className="kpi-foot">
                {analytics.dataset_scope === "cleaned_checkpoint"
                  ? "Deduplicated checkpoint slice"
                  : "Includes raw duplicates"}
              </span>
            </article>
          </section>

          <section className="split-grid" aria-label="Sensor comparison Plotly charts">
            <article className="panel">
              <div className="panel-head">
                <div>
                  <span className="eyebrow">PACKET VOLUME &amp; ANOMALIES</span>
                  <h3>Packet counts by sensor source</h3>
                </div>
                <span className="scope-badge cleaned">PLOTLY</span>
              </div>
              <PlotlyChart
                ariaLabel="Stacked bar chart of packet counts, missing values, and -999 sentinels by sensor source"
                data={packetComparisonData}
                height={275}
                caption="Compares non-null/non-sentinel packets (forest green) against null records (amber) and -999 sentinel values (terracotta) for each thermal source."
                layout={{
                  barmode: "stack",
                  yaxis: { title: { text: "Packets" } },
                  margin: { t: 40, r: 16, b: 44, l: 58 },
                }}
              />
            </article>

            <article className="panel">
              <div className="panel-head">
                <div>
                  <span className="eyebrow">SPATIAL COVERAGE</span>
                  <h3>Unique cells observed by source</h3>
                </div>
                <span className="panel-count mono">GRID: {formatNumber(gridCells)}</span>
              </div>
              <PlotlyChart
                ariaLabel="Bar chart of unique cells observed by each sensor source compared to total grid cells"
                data={uniqueCellsChartData}
                height={275}
                layout={{
                  showlegend: false,
                  yaxis: {
                    title: { text: "Unique cells" },
                    range: [0, Math.round(gridCells * 1.15)],
                  },
                  shapes: [
                    {
                      type: "line",
                      x0: -0.5,
                      x1: Math.max(0.5, analytics.sources.length - 0.5),
                      y0: gridCells,
                      y1: gridCells,
                      line: {
                        color: EDITORIAL_COLORS.terracotta,
                        width: 1.5,
                        dash: "dash",
                      },
                    },
                  ],
                  annotations: [
                    {
                      x: 0.98,
                      xref: "paper",
                      y: gridCells,
                      yanchor: "bottom",
                      text: `Full grid (${formatNumber(gridCells)})`,
                      showarrow: false,
                      font: {
                        size: 10,
                        family: "Cascadia Mono, Consolas, monospace",
                        color: EDITORIAL_COLORS.terracotta,
                      },
                    },
                  ],
                  margin: { t: 36, r: 16, b: 44, l: 58 },
                }}
                caption="Distinct spatial cells covered by each sensor versus the 4,096-cell grid limit. Fixed GROUND_A anchors remain sparse while SAT_A sweeps broadly."
              />
            </article>
          </section>

          <section className="panel" aria-label="Quality hint distribution comparison">
            <div className="panel-head">
              <div>
                <span className="eyebrow">QUALITY HINT HISTOGRAM</span>
                <h3>Quality score distribution by source</h3>
              </div>
              <span className="scope-badge cleaned">PLOTLY</span>
            </div>
            <PlotlyChart
              ariaLabel="Grouped bar chart of quality hint distributions across sensor sources"
              data={qualityHintChartData}
              height={265}
              caption="Distribution of source-reported quality_hint scores binned from 0.00 to 1.00. Higher concentration in the 0.80–1.00 bins indicates stronger observation confidence metadata."
              layout={{
                barmode: "group",
                yaxis: { title: { text: "Packets" } },
                xaxis: { title: { text: "quality_hint bin" } },
                margin: { t: 38, r: 16, b: 50, l: 58 },
              }}
            />
          </section>

          <section className="sensor-card-grid" aria-label="Sensor source cards">
            {analytics.sources.length === 0 ? (
              <div className="panel">
                <EmptyState
                  title="No sources match current filters"
                  description="Clear filters to inspect all registered thermal sensor sources."
                />
              </div>
            ) : (
              analytics.sources.map((sensor) => {
                const fractionCount = sensor.thermal_unit_distribution.fraction ?? 0;
                const pctCount = sensor.thermal_unit_distribution.pct ?? 0;

                return (
                  <article className="panel sensor-detail-card" key={sensor.source_id}>
                    <div className="panel-head compact">
                      <div className="sensor-title-group">
                        <div className="monogram forest">
                          <Radio size={15} />
                        </div>
                        <div>
                          <h3 className="mono">{sensor.source_id}</h3>
                          <span className="sensor-type-label">{sensor.sensor_type}</span>
                        </div>
                      </div>
                      <span className="tag amber">{sensor.thermal_units}</span>
                    </div>

                    <p className="sensor-desc">
                      {sensor.description || "No description provided."}
                    </p>

                    <div className="mini-kpi-grid">
                      <div>
                        <span>Packets</span>
                        <strong className="mono">
                          {formatNumber(sensor.total_packets)}
                        </strong>
                      </div>
                      <div>
                        <span>Unique cells</span>
                        <strong className="mono">
                          {formatNumber(sensor.unique_cells)}
                          <small>
                            {" "}
                            ({formatPercent(sensor.unique_cells, gridCells, 0)})
                          </small>
                        </strong>
                      </div>
                      <div>
                        <span>Missing / -999</span>
                        <strong className="mono tone-terracotta">
                          {formatNumber(sensor.missing_thermal_values)} /{" "}
                          {formatNumber(sensor.sentinel_minus_999)}
                        </strong>
                      </div>
                      <div>
                        <span>Duplicate IDs</span>
                        <strong
                          className={`mono ${
                            sensor.duplicate_packet_ids > 0 ? "tone-amber" : "tone-forest"
                          }`}
                        >
                          {formatNumber(sensor.duplicate_packet_ids)}
                        </strong>
                      </div>
                    </div>

                    <div className="subsection-block">
                      <div className="subsection-head">
                        <span>Thermal unit split</span>
                        <span className="mono subtle-meta">
                          delay med {sensor.arrival_delay_stats.median ?? "—"} · mean{" "}
                          {sensor.arrival_delay_stats.mean ?? "—"} · max{" "}
                          {sensor.arrival_delay_stats.max ?? "—"}
                        </span>
                      </div>
                      <SegmentedBar
                        segments={[
                          { label: "fraction", value: fractionCount, tone: "forest" },
                          { label: "pct", value: pctCount, tone: "amber" },
                        ]}
                      />
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </>
      )}

      <section className="panel" aria-label="Weather station quality directory">
        <div className="panel-head">
          <div className="sensor-title-group">
            <div className="monogram amber">
              <Wind size={15} />
            </div>
            <div>
              <span className="eyebrow">RAW WEATHER TELEMETRY STATIONS</span>
              <h3>
                Station quality directory
                {weatherSummary ? ` (${weatherSummary.station_count} stations)` : ""}
              </h3>
            </div>
          </div>

          <label className="search-field" aria-label="Filter weather stations">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              placeholder="Filter station ID (e.g. S04)…"
              value={stationQuery}
              onChange={(e) => setStationQuery(e.target.value)}
            />
          </label>
        </div>

        {!weatherSummary ? (
          <EmptyState
            compact
            title="Weather station summary unavailable"
            description="Connect to /api/quality to view per-station weather packet counts."
          />
        ) : (
          <>
            <div className="audit-tiles spaced-bottom">
              <div className="audit-tile">
                <span className="audit-tile-label">Total Packets (Raw)</span>
                <strong className="mono">{formatNumber(weatherSummary.total_packets)}</strong>
                <span className="inline-status forest">
                  {weatherSummary.station_count} active stations
                </span>
              </div>
              <div className="audit-tile">
                <span className="audit-tile-label">Total Missing Fields</span>
                <strong className="mono">{formatNumber(totalWeatherMissing)}</strong>
                <span className="inline-status terracotta">
                  wind_speed {weatherSummary.missing_values.wind_speed ?? 0} · temp{" "}
                  {weatherSummary.missing_values.temp_c ?? 0}
                </span>
              </div>
              <div className="audit-tile">
                <span className="audit-tile-label">Arrival Delay Avg</span>
                <strong className="mono">
                  {weatherSummary.arrival_delay.average_steps ?? "—"} steps
                </strong>
                <span className="inline-status amber">
                  range {weatherSummary.arrival_delay.minimum_steps ?? "—"}–
                  {weatherSummary.arrival_delay.maximum_steps ?? "—"} steps
                </span>
              </div>
              <div className="audit-tile">
                <span className="audit-tile-label">Speed Units</span>
                <div className="tight-segmented">
                  <SegmentedBar
                    segments={[
                      {
                        label: "km/h",
                        value: weatherSummary.speed_unit_distribution["km/h"] ?? 0,
                        tone: "amber",
                      },
                      {
                        label: "m/s",
                        value: weatherSummary.speed_unit_distribution["m/s"] ?? 0,
                        tone: "forest",
                      },
                    ]}
                  />
                </div>
              </div>
            </div>

            {weatherStations.length === 0 ? (
              <EmptyState
                compact
                title="No stations match your filter"
                description={`No weather station ID matched "${stationQuery}".`}
              />
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Station</th>
                        <th>Packets</th>
                        <th>Wind Speed Missing</th>
                        <th>Wind Dir Missing</th>
                        <th>Temp Missing</th>
                        <th>Humidity Missing</th>
                        <th>Units (m/s · km/h)</th>
                        <th>Delay Avg (Min–Max)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleStations.map(([id, st]) => (
                        <tr key={id}>
                          <td className="mono strong-cell">{id}</td>
                          <td className="mono">{formatNumber(st.total_packets)}</td>
                          <td
                            className={`mono ${
                              (st.missing_values.wind_speed ?? 0) > 0
                                ? "tone-terracotta"
                                : ""
                            }`}
                          >
                            {st.missing_values.wind_speed ?? 0}
                          </td>
                          <td className="mono">{st.missing_values.wind_from_deg ?? 0}</td>
                          <td className="mono">{st.missing_values.temp_c ?? 0}</td>
                          <td className="mono">{st.missing_values.humidity_pct ?? 0}</td>
                          <td className="mono">
                            {st.speed_unit_distribution["m/s"] ?? 0} /{" "}
                            {st.speed_unit_distribution["km/h"] ?? 0}
                          </td>
                          <td className="mono">
                            {st.arrival_delay.average_steps ?? "—"} (
                            {st.arrival_delay.minimum_steps ?? "—"}–
                            {st.arrival_delay.maximum_steps ?? "—"})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {stationQuery.trim().length === 0 && weatherStations.length > 12 && (
                  <div className="table-expand-row">
                    <span className="subtle-meta">
                      Showing {visibleStations.length} of {weatherStations.length} stations
                    </span>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => setShowAllStations((prev) => !prev)}
                    >
                      {showAllStations
                        ? "Collapse to first 12"
                        : `Show all ${weatherStations.length} stations`}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
