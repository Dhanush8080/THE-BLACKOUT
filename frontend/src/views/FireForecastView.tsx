import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Flame, RefreshCw } from "lucide-react";
import {
  fetchEngineForecast,
  fetchEngineTrust,
  fetchEngineValidation,
} from "../api/client";
import { PlotlyChart } from "../components/PlotlyChart";
import { EmptyState } from "../components/StateViews";
import type {
  EngineForecastResponse,
  EngineLayer,
  EngineScenario,
  EngineTrustResponse,
  EngineValidationResponse,
} from "../types/api";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { formatNumber } from "../utils/format";
import {
  CANVAS_PX,
  COVER_NAMES,
  canvasPointToCell,
  decodeBase64Bytes,
  decodeTerrain,
  drawProbHeatmap,
  drawTerrainBase,
  drawTruthOutline,
  drawWindCompass,
} from "../utils/gridCanvas";

const SCENARIOS: EngineScenario[] = ["CAL01", "BLIND01", "BLIND02"];
const CUTOFFS = [18, 30, 42, 54, 66] as const;
const LAYERS: Array<{ id: EngineLayer; label: string }> = [
  { id: "burning", label: "Burning now" },
  { id: "affected", label: "Affected now" },
  { id: "new30", label: "New in 30 min" },
  { id: "new60", label: "New in 60 min" },
];

interface HoverCell {
  cellId: string;
  row: number;
  col: number;
  prob: number;
  cover: string;
  fuel: number;
  elevM: number;
}

export function FireForecastView() {
  const [scenario, setScenario] = useState<EngineScenario>("CAL01");
  const [cutoff, setCutoff] = useState<number>(30);
  const [layer, setLayer] = useState<EngineLayer>("affected");
  const [showTruth, setShowTruth] = useState(false);
  const [hover, setHover] = useState<HoverCell | null>(null);

  const [forecast, setForecast] = useState<EngineForecastResponse | null>(null);
  const [trust, setTrust] = useState<EngineTrustResponse | null>(null);
  const [validation, setValidation] = useState<EngineValidationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      try {
        const [fcRes, trRes, valRes] = await Promise.all([
          fetchEngineForecast(scenario, cutoff, layer, controller.signal),
          fetchEngineTrust(scenario, cutoff, controller.signal),
          validation
            ? Promise.resolve(validation)
            : fetchEngineValidation(controller.signal),
        ]);
        setForecast(fcRes);
        setTrust(trRes);
        setValidation(valRes);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load wildfire forecast outputs from backend.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
    // validation is cached once fetched
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, cutoff, layer]);

  const handleRetry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fcRes, trRes, valRes] = await Promise.all([
        fetchEngineForecast(scenario, cutoff, layer),
        fetchEngineTrust(scenario, cutoff),
        fetchEngineValidation(),
      ]);
      setForecast(fcRes);
      setTrust(trRes);
      setValidation(valRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load wildfire forecast outputs.",
      );
    } finally {
      setLoading(false);
    }
  }, [scenario, cutoff, layer]);

  const decoded = useMemo(() => {
    if (!forecast) return null;
    return {
      terrain: decodeTerrain(forecast.terrain),
      probs: decodeBase64Bytes(forecast.grid_b64),
      truth: forecast.truth_b64 ? decodeBase64Bytes(forecast.truth_b64) : null,
    };
  }, [forecast]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !forecast || !decoded) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawTerrainBase(ctx, decoded.terrain);
    drawProbHeatmap(ctx, decoded.probs);
    if (showTruth && forecast.truth_available && decoded.truth) {
      drawTruthOutline(ctx, decoded.truth, layer === "burning");
    }
    drawWindCompass(ctx, forecast.wind);
  }, [forecast, decoded, showTruth, layer]);

  const handlePointerMove = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || !forecast || !decoded) return;
    const hit = canvasPointToCell(canvasRef.current, event.clientX, event.clientY);
    if (!hit) {
      setHover(null);
      return;
    }
    const { row, col, index } = hit;
    const elevRange = forecast.terrain.elev_max_m - forecast.terrain.elev_min_m;
    const elevM =
      forecast.terrain.elev_min_m + (decoded.terrain.elev[index] / 255) * elevRange;
    setHover({
      cellId: `C${String(index).padStart(4, "0")}`,
      row,
      col,
      prob: decoded.probs[index] / 255,
      cover: COVER_NAMES[decoded.terrain.cover[index]] ?? "Rock",
      fuel: decoded.terrain.fuel[index] / 255,
      elevM,
    });
  };

  const trustChartData = useMemo(() => {
    if (!trust || trust.history.length === 0) return [];
    const steps = trust.history.map((h) => h.step);
    return [
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "DRONE_A",
        x: steps,
        y: trust.history.map((h) => h.DRONE_A),
        line: { color: EDITORIAL_COLORS.forest, width: 2 },
      },
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "DRONE_B",
        x: steps,
        y: trust.history.map((h) => h.DRONE_B),
        line: { color: EDITORIAL_COLORS.terracotta, width: 2 },
      },
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "SAT_A",
        x: steps,
        y: trust.history.map((h) => h.SAT_A),
        line: { color: EDITORIAL_COLORS.amber, width: 2 },
      },
      {
        type: "scatter" as const,
        mode: "lines" as const,
        name: "GROUND_A",
        x: steps,
        y: trust.history.map((h) => h.GROUND_A),
        line: { color: EDITORIAL_COLORS.forestLight, width: 2 },
      },
    ];
  }, [trust]);

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Precomputed 64×64 wildfire state reconstruction and probabilistic forecasts from
          the particle filter and calibrated fusion layer. Uses strictly packets with{" "}
          <span className="mono">available_step &lt;= cutoff_step</span>; cell index{" "}
          <span className="mono">row × 64 + col</span> with row increasing northwards.
        </p>
      </section>

      <section className="panel filter-panel" aria-label="Forecast selectors">
        <div className="filter-bar">
          <label className="select-label">
            <span>Scenario</span>
            <select
              className="select-input mono"
              value={scenario}
              onChange={(e) => {
                const next = e.target.value as EngineScenario;
                setScenario(next);
                if (next !== "CAL01") setShowTruth(false);
              }}
            >
              {SCENARIOS.map((s) => (
                <option key={s} value={s}>
                  {s} {s === "CAL01" ? "(calibration)" : "(blind)"}
                </option>
              ))}
            </select>
          </label>

          <div className="filter-pills" role="group" aria-label="Checkpoint cutoff">
            {CUTOFFS.map((c) => (
              <button
                key={c}
                type="button"
                className={`pill-btn mono ${cutoff === c ? "active" : ""}`}
                onClick={() => setCutoff(c)}
              >
                {c * 10}m
              </button>
            ))}
          </div>

          <div className="filter-pills" role="group" aria-label="Forecast layer">
            {LAYERS.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`pill-btn ${layer === l.id ? "active" : ""}`}
                onClick={() => setLayer(l.id)}
              >
                {l.label}
              </button>
            ))}
          </div>

          {scenario === "CAL01" && (
            <button
              type="button"
              className={`pill-btn ${showTruth ? "active" : ""}`}
              onClick={() => setShowTruth((prev) => !prev)}
            >
              Truth outline: {showTruth ? "On" : "Off"}
            </button>
          )}

          <div className="filter-bar-status">
            {loading && <RefreshCw size={14} className="spin" aria-label="Loading" />}
            <span className={`scope-badge ${scenario === "CAL01" ? "raw" : "cleaned"}`}>
              {scenario === "CAL01" ? "CAL01 · TRUTH AVAILABLE" : `${scenario} · BLIND`}
            </span>
          </div>
        </div>
      </section>

      {error && (
        <div className="panel inline-error-panel" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <strong>Unable to load forecast outputs</strong>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="btn-ghost-sm"
            onClick={() => void handleRetry()}
          >
            <RefreshCw size={13} /> Retry
          </button>
        </div>
      )}

      {!forecast && loading ? (
        <div className="split-grid">
          <div className="skeleton-card panel" style={{ height: 480 }} />
          <div className="skeleton-card panel" style={{ height: 480 }} />
        </div>
      ) : !forecast ? (
        <div className="panel">
          <EmptyState
            title="No forecast map available"
            description="Run 'python run_pipeline.py' inside engine/ to generate outputs/maps.pkl."
          />
        </div>
      ) : (
        <section className="engine-layout">
          <article className="panel engine-map-panel">
            <div className="panel-head compact">
              <div className="sensor-title-group">
                <div className="monogram amber">
                  <Flame size={16} />
                </div>
                <div>
                  <h3>
                    <span className="mono">{forecast.scenario}</span> ·{" "}
                    {forecast.layer_label}
                  </h3>
                  <span className="subtle-meta mono">
                    Cutoff step {forecast.cutoff_step} ({forecast.cutoff_minute} min) ·
                    range {forecast.min_prob.toFixed(2)}–{forecast.max_prob.toFixed(2)}
                  </span>
                </div>
              </div>
              <span className="scope-badge cleaned">64 × 64 CANVAS</span>
            </div>

            <div className="canvas-frame">
              <canvas
                ref={canvasRef}
                width={CANVAS_PX}
                height={CANVAS_PX}
                className="grid-canvas"
                aria-label={`${forecast.scenario} ${forecast.layer_label} 64x64 probability heatmap`}
                onMouseMove={handlePointerMove}
                onMouseLeave={() => setHover(null)}
              />
            </div>

            <div className="cell-inspector mono">
              {hover ? (
                <>
                  <span>{hover.cellId}</span>
                  <span>
                    row {hover.row}, col {hover.col}
                  </span>
                  <span>p = {(hover.prob * 100).toFixed(1)}%</span>
                  <span>{hover.cover}</span>
                  <span>fuel {hover.fuel.toFixed(2)}</span>
                  <span>{hover.elevM.toFixed(0)} m</span>
                </>
              ) : (
                <span className="subtle-meta">
                  Hover over the grid to inspect cell ID, probability, land cover,
                  sanitized fuel density, and elevation. North is up (row 63 top).
                </span>
              )}
            </div>

            <p className="chart-caption">
              Terrain basemap shaded by elevation (forest green, olive grass, brown shrub,
              grey rock; {forecast.terrain.invalid_fuel_density_masked} invalid{" "}
              <span className="mono">-999</span> fuel values masked &amp; median-imputed).
              Amber-to-terracotta overlay shows calibrated probability built strictly from
              packets with <span className="mono">available_step &lt;= {forecast.cutoff_step}</span>.
              {scenario === "CAL01" && showTruth
                ? " White cell outlines show ground truth from calibration_truth.csv."
                : ""}
            </p>
          </article>

          <div className="engine-side-stack">
            <article className="panel">
              <div className="panel-head compact">
                <div>
                  <span className="eyebrow">CHECKPOINT SUMMARY</span>
                  <h3>Expected cells</h3>
                </div>
                <span className="panel-count mono">
                  {forecast.wind.speed_ms.toFixed(1)} m/s wind
                </span>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Layer</th>
                      <th>Expected Cells</th>
                      <th>Area (ha)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {LAYERS.map((l) => (
                      <tr key={l.id} className={l.id === layer ? "highlight-row" : ""}>
                        <td className="strong-cell">{l.label}</td>
                        <td className="mono">
                          {formatNumber(Math.round(forecast.expected_cells[l.id]))}
                        </td>
                        <td className="mono">
                          {forecast.expected_cells[l.id].toFixed(1)} ha
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="chart-caption">
                One 100 m × 100 m cell equals 1 hectare. Expected cells equal the sum of
                per-cell probabilities across the 4,096-cell grid.
              </p>
            </article>

            <article className="panel">
              <div className="panel-head compact">
                <div>
                  <span className="eyebrow">ONLINE PARTICLE-FILTER WEIGHTING</span>
                  <h3>Sensor trust</h3>
                </div>
                <span className="panel-count mono">1.0 = TYPICAL</span>
              </div>

              {!trust ? (
                <EmptyState
                  compact
                  title="Trust history unavailable"
                  description="Sensor trust logs could not be loaded for this checkpoint."
                />
              ) : (
                <>
                  <div className="table-wrap spaced-bottom">
                    <table>
                      <thead>
                        <tr>
                          <th>Source</th>
                          <th>Trust at S{trust.cutoff_step}</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trust.sources.map((src) => {
                          const val =
                            trust.latest[src as keyof typeof trust.latest] as number;
                          const cls =
                            val < 0.85
                              ? "terracotta"
                              : val > 1.05
                                ? "forest"
                                : "amber";
                          return (
                            <tr key={src}>
                              <td className="mono strong-cell">{src}</td>
                              <td className="mono">{val.toFixed(2)}</td>
                              <td>
                                <span className={`tag ${cls}`}>
                                  {val < 0.85
                                    ? "Down-weighted"
                                    : val > 1.05
                                      ? "High agreement"
                                      : "Typical"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <PlotlyChart
                    ariaLabel="Sensor trust weights over simulation steps"
                    data={trustChartData}
                    height={200}
                    caption="Online per-source trust drops when a sensor disagrees with the particle ensemble more than the other sources (1.00 dashed baseline)."
                    layout={{
                      xaxis: { title: { text: "Step" } },
                      yaxis: { title: { text: "Trust" } },
                      shapes: [
                        {
                          type: "line",
                          x0: 1,
                          x1: Math.max(1, trust.cutoff_step),
                          y0: 1.0,
                          y1: 1.0,
                          line: {
                            color: EDITORIAL_COLORS.neutral,
                            width: 1,
                            dash: "dash",
                          },
                        },
                      ],
                      margin: { t: 32, r: 12, b: 42, l: 48 },
                    }}
                  />
                </>
              )}
            </article>
          </div>
        </section>
      )}

      {validation && (
        <section className="panel" aria-label="CAL01 model validation metrics">
          <div className="panel-head">
            <div>
              <span className="eyebrow">
                MODEL CARD &amp; LEAVE-ONE-CHECKPOINT-OUT VALIDATION
              </span>
              <h3>CAL01 validation metrics</h3>
            </div>
            <span className="panel-count mono">
              scale {validation.model_card.spread_scale} · burn_steps{" "}
              {validation.model_card.burn_steps} · transition AUC{" "}
              {validation.model_card.transition_model.holdout_auc.toFixed(3)}
            </span>
          </div>

          <div className="disclaimer-inline">
            <span>
              <strong>Optimism caveat:</strong> Only one labelled scenario (
              <span className="mono">CAL01</span>) is supplied, and spread parameters were
              fitted on it—so leave-one-checkpoint-out scores below are optimistic. Blind
              accuracy on <span className="mono">BLIND01</span> /{" "}
              <span className="mono">BLIND02</span> is unknown.
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Target</th>
                  <th>Method</th>
                  <th>Selected?</th>
                  <th>Brier (lower is better)</th>
                  <th>AUC (higher is better)</th>
                </tr>
              </thead>
              <tbody>
                {validation.validation_summary.map((row) => {
                  const isSelected =
                    validation.model_card.selected[row.target] === row.method;
                  return (
                    <tr
                      key={`${row.target}-${row.method}`}
                      className={isSelected ? "highlight-row" : ""}
                    >
                      <td className="mono strong-cell">{row.target}</td>
                      <td className="mono">{row.method}</td>
                      <td>
                        {isSelected ? (
                          <span className="tag forest">Selected</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="mono">{row.brier.toFixed(4)}</td>
                      <td className="mono">
                        {row.auc !== null ? row.auc.toFixed(4) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="chart-caption">
            Compares the calibrated fusion methods against physics ensemble, raw thermal,
            and base-rate baselines on <span className="mono">CAL01</span>. Best method
            per target is selected by lowest Brier score.
          </p>
        </section>
      )}
    </div>
  );
}
