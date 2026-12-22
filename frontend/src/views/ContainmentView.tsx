import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Pause, Play, RefreshCw, ShieldAlert } from "lucide-react";
import { fetchEngineContainment } from "../api/client";
import { PlotlyChart } from "../components/PlotlyChart";
import { EmptyState } from "../components/StateViews";
import type {
  EngineContainmentResponse,
  EngineScenario,
  EngineStrategy,
} from "../types/api";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import {
  CANVAS_PX,
  CELL_PX,
  GRID_N,
  decodeBase64Bytes,
  decodeTerrain,
  drawProbHeatmap,
  drawTerrainBase,
  drawWindCompass,
  fillCell,
} from "../utils/gridCanvas";

const SCENARIOS: EngineScenario[] = ["CAL01", "BLIND01", "BLIND02"];
const STRATEGIES: Array<{ id: EngineStrategy; label: string }> = [
  { id: "no_action", label: "No action" },
  { id: "nearest_front", label: "Nearest front" },
  { id: "optimised", label: "Optimised" },
];
const UNIT_COUNTS = [2, 4, 6] as const;

const STRATEGY_META: Record<EngineStrategy, { label: string; color: string }> = {
  no_action: { label: "No action", color: EDITORIAL_COLORS.neutral },
  nearest_front: { label: "Nearest front", color: EDITORIAL_COLORS.amber },
  optimised: { label: "Optimised", color: EDITORIAL_COLORS.forestMid },
};

export function ContainmentView() {
  const [scenario, setScenario] = useState<EngineScenario>("CAL01");
  const [strategy, setStrategy] = useState<EngineStrategy>("optimised");
  const [unitCount, setUnitCount] = useState<number>(6);
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);

  const [run, setRun] = useState<EngineContainmentResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const effectiveUnits = strategy === "no_action" ? 0 : unitCount;

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setPlaying(false);
      try {
        const res = await fetchEngineContainment(
          scenario,
          strategy,
          effectiveUnits,
          controller.signal,
        );
        setRun(res);
        setStepIdx((prev) => Math.min(prev, Math.max(0, res.affected_b64.length - 1)));
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load containment simulation from backend.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, [scenario, strategy, effectiveUnits]);

  const handleRetry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchEngineContainment(scenario, strategy, effectiveUnits);
      setRun(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load containment simulation.",
      );
    } finally {
      setLoading(false);
    }
  }, [scenario, strategy, effectiveUnits]);

  const maxIdx = run ? Math.max(0, run.affected_b64.length - 1) : 54;

  // Animation playback timer
  useEffect(() => {
    if (!playing || !run) return;
    const id = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= maxIdx) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 180);
    return () => window.clearInterval(id);
  }, [playing, run, maxIdx]);

  const decoded = useMemo(() => {
    if (!run) return null;
    return {
      terrain: decodeTerrain(run.terrain),
      affected: run.affected_b64.map(decodeBase64Bytes),
      burning: run.burning_b64.map(decodeBase64Bytes),
      treatStep: decodeBase64Bytes(run.treat_step_b64),
    };
  }, [run]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !run || !decoded) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const idx = Math.min(stepIdx, decoded.affected.length - 1);
    const simStep = run.start_step + idx;

    drawTerrainBase(ctx, decoded.terrain);
    drawProbHeatmap(ctx, decoded.affected[idx]);

    // Active burning overlay (pale amber-white core)
    const burn = decoded.burning[idx];
    for (let i = 0; i < burn.length; i++) {
      if (burn[i] > 64) {
        fillCell(ctx, i, `rgba(255, 248, 200, ${(burn[i] / 255).toFixed(3)})`);
      }
    }

    // Treated firebreak cells (crisp cyan-teal line)
    const tr = decoded.treatStep;
    for (let i = 0; i < tr.length; i++) {
      if (tr[i] !== 255 && tr[i] <= simStep) {
        fillCell(ctx, i, "#1aa8c4");
      }
    }

    // Crew unit markers (U1..Un), clamped inside canvas bounds so corner units stay fully visible
    const unitPositions = run.units_history[idx] ?? [];
    const pad = 11;
    unitPositions.forEach((pos, k) => {
      const x = Math.min(CANVAS_PX - pad, Math.max(pad, pos[1] * CELL_PX + CELL_PX / 2));
      const y = Math.min(
        CANVAS_PX - pad,
        Math.max(pad, (GRID_N - 1 - pos[0]) * CELL_PX + CELL_PX / 2),
      );
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = "#faf8f3";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#1b2e26";
      ctx.stroke();
      ctx.fillStyle = "#1b2e26";
      ctx.font = "700 9px 'Cascadia Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`U${k + 1}`, x, y + 0.5);
      ctx.restore();
    });

    const wind = run.winds[idx];
    if (wind) drawWindCompass(ctx, wind);
  }, [run, decoded, stepIdx]);

  const areaChartData = useMemo(() => {
    if (!run) return [];
    const xHours = Array.from(
      { length: run.area_curve.length },
      (_, i) => ((run.start_step + i) * run.step_minutes) / 60,
    );
    return run.comparison.map((item) => {
      const meta = STRATEGY_META[item.strategy];
      const isActive = item.strategy === strategy;
      return {
        type: "scatter" as const,
        mode: "lines" as const,
        name: meta.label,
        x: xHours,
        y: item.area_curve,
        line: {
          color: meta.color,
          width: isActive ? 3 : 2,
          dash: item.strategy === "no_action" ? ("dot" as const) : ("solid" as const),
        },
      };
    });
  }, [run, strategy]);

  const currentSimStep = run ? run.start_step + stepIdx : 18;
  const currentMinute = currentSimStep * (run?.step_minutes ?? 10);
  const currentHour = currentMinute / 60;

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Replay and compare <strong>No action</strong>, <strong>Nearest front</strong>,
          and <strong>Optimised</strong> ring-firebreak strategies under identical
          starting conditions and random draws (steps 18–72, 180–720 min).
        </p>
      </section>

      <div className="disclaimer-inline">
        <span>
          <strong>Simulator &amp; crew assumptions:</strong> Results come from our own
          stochastic simulator to rank strategies only—not real-world savings. Crew action
          is our assumption: straight-line travel at unit speed, treat up to{" "}
          <span className="mono">capacity_cells</span> nearby cells, then wait{" "}
          <span className="mono">cooldown_min</span>.
        </span>
      </div>

      <section className="panel filter-panel" aria-label="Containment controls">
        <div className="filter-bar">
          <label className="select-label">
            <span>Scenario</span>
            <select
              className="select-input mono"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as EngineScenario)}
            >
              {SCENARIOS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>

          <div className="filter-pills" role="group" aria-label="Strategy">
            {STRATEGIES.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`pill-btn ${strategy === st.id ? "active" : ""}`}
                onClick={() => setStrategy(st.id)}
              >
                {st.label}
              </button>
            ))}
          </div>

          <div className="filter-pills" role="group" aria-label="Unit count">
            {UNIT_COUNTS.map((n) => (
              <button
                key={n}
                type="button"
                className={`pill-btn mono ${unitCount === n ? "active" : ""}`}
                onClick={() => setUnitCount(n)}
                disabled={strategy === "no_action"}
                title={
                  strategy === "no_action"
                    ? "Unit count applies to active strategies (used for comparison table)"
                    : undefined
                }
              >
                {n} units
              </button>
            ))}
          </div>

          <div className="filter-bar-status">
            {loading && <RefreshCw size={14} className="spin" aria-label="Loading" />}
            <span className="scope-badge cleaned">SIMULATOR REPLAY</span>
          </div>
        </div>
      </section>

      {error && (
        <div className="panel inline-error-panel" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <strong>Unable to load containment simulation</strong>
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

      {!run && loading ? (
        <div className="split-grid">
          <div className="skeleton-card panel" style={{ height: 500 }} />
          <div className="skeleton-card panel" style={{ height: 500 }} />
        </div>
      ) : !run ? (
        <div className="panel">
          <EmptyState
            title="No containment run available"
            description="Run 'python run_containment.py' inside engine/ to generate outputs/runs.pkl."
          />
        </div>
      ) : (
        <section className="engine-layout">
          <article className="panel engine-map-panel">
            <div className="panel-head compact">
              <div className="sensor-title-group">
                <div className="monogram forest">
                  <ShieldAlert size={16} />
                </div>
                <div>
                  <h3>
                    <span className="mono">{run.scenario}</span> ·{" "}
                    {STRATEGY_META[run.strategy].label}
                    {run.units > 0 ? ` (${run.units} units)` : ""}
                  </h3>
                  <span className="subtle-meta mono">
                    Step {currentSimStep} · t = {currentMinute} min (
                    {currentHour.toFixed(1)} h)
                  </span>
                </div>
              </div>
              <span className="scope-badge raw">
                {run.area_curve[stepIdx]?.toFixed(0) ?? "—"} ha mean
              </span>
            </div>

            <div className="replay-controls">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  if (playing) {
                    setPlaying(false);
                  } else {
                    if (stepIdx >= maxIdx) setStepIdx(0);
                    setPlaying(true);
                  }
                }}
              >
                {playing ? (
                  <>
                    <Pause size={14} /> Pause
                  </>
                ) : (
                  <>
                    <Play size={14} /> Play
                  </>
                )}
              </button>

              <input
                type="range"
                min={0}
                max={maxIdx}
                value={stepIdx}
                className="replay-slider"
                aria-label="Simulation time step"
                onChange={(e) => {
                  setPlaying(false);
                  setStepIdx(Number(e.target.value));
                }}
              />

              <span className="mono replay-time">t = {currentMinute} min</span>
            </div>

            <div className="canvas-frame">
              <canvas
                ref={canvasRef}
                width={CANVAS_PX}
                height={CANVAS_PX}
                className="grid-canvas"
                aria-label={`${run.scenario} ${run.strategy} containment simulation replay`}
              />
            </div>

            <p className="chart-caption">
              Amber/terracotta: probability a cell has been affected across 100 simulated
              futures. Pale yellow: actively burning core. Teal: firebreak cells treated
              by crews. Markers (<span className="mono">U1–U{Math.max(1, run.units)}</span>
              ) show unit positions.
            </p>
          </article>

          <div className="engine-side-stack">
            <article className="panel">
              <div className="panel-head compact">
                <div>
                  <span className="eyebrow">IDENTICAL START &amp; RANDOM DRAWS</span>
                  <h3>Strategy KPI comparison ({run.comparison_units} units)</h3>
                </div>
              </div>

              <div className="table-wrap">
                <table className="compact-kpi-table">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      {run.comparison.map((c) => (
                        <th key={c.strategy}>{STRATEGY_META[c.strategy].label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="strong-cell">Mean burned at 12 h (ha)</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          {c.kpi.burned_ha.toFixed(0)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="strong-cell">Bad case, p90 (ha)</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          {c.kpi.burned_p90.toFixed(0)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="strong-cell">Cells treated</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          {c.kpi.cells_treated}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="strong-cell">Unit travel (km)</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          {c.kpi.travel_km.toFixed(1)}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="strong-cell">Futures contained</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          {Math.round(c.kpi.contained_share * 100)}%
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="strong-cell">Containment time</td>
                      {run.comparison.map((c) => (
                        <td key={c.strategy} className="mono">
                          <span className="subtle-meta">
                            {c.kpi.containment_min !== null
                              ? `${c.kpi.containment_min.toFixed(0)} min`
                              : "Not contained"}
                          </span>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>

              <p className="chart-caption">
                The fire is rarely fully contained by 12 h (under 10% of simulated
                futures). No containment time is reported when fewer than 50% of futures
                are out.
              </p>
            </article>

            <article className="panel">
              <div className="panel-head compact">
                <div>
                  <span className="eyebrow">SIMULATED FOOTPRINT TRAJECTORY</span>
                  <h3>Mean affected area over time</h3>
                </div>
                <span className="scope-badge cleaned">PLOTLY</span>
              </div>

              <PlotlyChart
                ariaLabel="Line chart comparing mean affected hectares over time across No action, Nearest front, and Optimised strategies"
                data={areaChartData}
                height={255}
                caption="Active strategy is drawn thicker. Vertical dashed cursor tracks the current replay step (t = 3 h to 12 h)."
                layout={{
                  xaxis: { title: { text: "Simulation time (hours)" }, range: [3, 12] },
                  yaxis: { title: { text: "Mean area (ha)" } },
                  shapes: [
                    {
                      type: "line",
                      x0: currentHour,
                      x1: currentHour,
                      y0: 0,
                      y1: 1,
                      yref: "paper",
                      line: {
                        color: EDITORIAL_COLORS.terracotta,
                        width: 1.5,
                        dash: "dash",
                      },
                    },
                  ],
                  margin: { t: 36, r: 14, b: 44, l: 58 },
                }}
              />
            </article>
          </div>
        </section>
      )}
    </div>
  );
}
