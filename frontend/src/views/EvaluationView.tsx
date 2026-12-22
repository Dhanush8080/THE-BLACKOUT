import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  Info,
  PlayCircle,
  RefreshCw,
} from "lucide-react";
import {
  fetchEvaluationInputs,
  fetchEvaluationReportDetail,
  fetchEvaluationReports,
  fetchEvaluationStatus,
  postRunEvaluation,
  postValidatePrediction,
} from "../api/client";
import { PlotlyChart } from "../components/PlotlyChart";
import { EmptyState } from "../components/StateViews";
import type {
  EvaluationInputsResponse,
  EvaluationReportDetail,
  EvaluationReportSummary,
  EvaluationStatusResponse,
  EvaluationValidationResponse,
} from "../types/api";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { formatNumber } from "../utils/format";

function fmtMetric(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return value.toFixed(digits);
}

function splitBadgeLabel(scenario: string): { text: string; tone: string } {
  if (scenario === "CAL01") {
    return { text: "CAL01 · CALIBRATION EVALUATION", tone: "raw" };
  }
  if (scenario === "BLIND01" || scenario === "BLIND02") {
    return { text: `${scenario} · STRUCTURAL VALIDATION ONLY`, tone: "cleaned" };
  }
  return { text: "ALL SCENARIOS (MIXED RULES)", tone: "cleaned" };
}

export function EvaluationView() {
  const [status, setStatus] = useState<EvaluationStatusResponse | null>(null);
  const [inputs, setInputs] = useState<EvaluationInputsResponse | null>(null);
  const [reports, setReports] = useState<EvaluationReportSummary[]>([]);
  const [selectedReport, setSelectedReport] = useState<EvaluationReportDetail | null>(
    null,
  );
  const [validationResult, setValidationResult] =
    useState<EvaluationValidationResponse | null>(null);

  const [filename, setFilename] = useState("");
  const [scenarioFilter, setScenarioFilter] = useState("");
  const [cutoffFilter, setCutoffFilter] = useState("");
  const [targetFilter, setTargetFilter] = useState("");
  const [threshold, setThreshold] = useState("0.5");

  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    const [st, inp, reps] = await Promise.all([
      fetchEvaluationStatus(signal),
      fetchEvaluationInputs(signal),
      fetchEvaluationReports(signal),
    ]);
    setStatus(st);
    setInputs(inp);
    setReports(reps);
    setFilename((prev) =>
      prev && inp.files.some((f) => f.filename === prev)
        ? prev
        : (inp.files[0]?.filename ?? ""),
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function init() {
      try {
        await loadAll(controller.signal);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load benchmark evaluation status.",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void init();
    return () => controller.abort();
  }, [loadAll]);

  const handleRefresh = async () => {
    setLoading(true);
    setError(null);
    try {
      await loadAll();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to refresh benchmark evaluation status.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleValidate = async () => {
    if (!filename) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await postValidatePrediction({
        filename,
        scenario_id: scenarioFilter || null,
        cutoff_step: cutoffFilter ? Number(cutoffFilter) : null,
        target: targetFilter || null,
      });
      setValidationResult(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Validation request failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleRunEvaluation = async () => {
    if (!filename) return;
    const parsedThreshold = Number(threshold);
    if (Number.isNaN(parsedThreshold) || parsedThreshold < 0 || parsedThreshold > 1) {
      setActionError("Threshold must be a number between 0.0 and 1.0.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const report = await postRunEvaluation({
        filename,
        scenario_id: scenarioFilter || null,
        cutoff_step: cutoffFilter ? Number(cutoffFilter) : null,
        target: targetFilter || null,
        threshold: parsedThreshold,
      });
      setSelectedReport(report);
      const reps = await fetchEvaluationReports();
      setReports(reps);
      const st = await fetchEvaluationStatus();
      setStatus(st);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Evaluation run failed.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenReport = async (reportId: string) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const detail = await fetchEvaluationReportDetail(reportId);
      setSelectedReport(detail);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to load report.");
    } finally {
      setActionBusy(false);
    }
  };

  const coverageRows = useMemo(
    () => selectedReport?.group_coverage ?? validationResult?.group_coverage ?? [],
    [selectedReport, validationResult],
  );

  const missingChartData = useMemo(() => {
    if (coverageRows.length === 0) return [];
    const labels = coverageRows.map(
      (g) => `${g.scenario_id} S${g.cutoff_step} ${g.target}`,
    );
    return [
      {
        type: "bar" as const,
        name: "Valid records",
        x: labels,
        y: coverageRows.map((g) => g.valid_records),
        marker: { color: EDITORIAL_COLORS.forestMid },
      },
      {
        type: "bar" as const,
        name: "Missing records",
        x: labels,
        y: coverageRows.map((g) => g.missing_records),
        marker: { color: EDITORIAL_COLORS.terracotta },
      },
    ];
  }, [coverageRows]);

  const confusionData = useMemo(() => {
    const cm = selectedReport?.metrics?.confusion_matrix;
    if (!cm) return [];
    return [
      {
        type: "heatmap" as const,
        x: ["Pred 0", "Pred 1"],
        y: ["Actual 1", "Actual 0"],
        z: [
          [cm.fn, cm.tp],
          [cm.tn, cm.fp],
        ],
        text: [
          [`FN: ${formatNumber(cm.fn)}`, `TP: ${formatNumber(cm.tp)}`],
          [`TN: ${formatNumber(cm.tn)}`, `FP: ${formatNumber(cm.fp)}`],
        ],
        texttemplate: "%{text}",
        colorscale: [
          [0, "#f4f1ea"],
          [0.5, "#d1a752"],
          [1, "#233b31"],
        ] as Array<[number, string]>,
        showscale: false,
      },
    ];
  }, [selectedReport]);

  if (loading && !status) {
    return (
      <div className="view-stack" role="status" aria-live="polite">
        <div className="skeleton-card hero" />
        <div className="metrics-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="skeleton-card kpi" key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (error && !status) {
    return (
      <div className="panel inline-error-panel" role="alert">
        <AlertCircle size={22} aria-hidden="true" />
        <div>
          <strong>Unable to load Benchmark Evaluation</strong>
          <p>{error}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleRefresh()}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  const splitBadge = splitBadgeLabel(scenarioFilter || "ALL");
  const activeMetrics = selectedReport?.metrics ?? null;

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Reproducible, offline evaluation framework for externally supplied prediction
          CSV files. Performs truth-based scoring <strong>only</strong> on{" "}
          <span className="mono">CAL01</span> and structural validation{" "}
          <strong>only</strong> on <span className="mono">BLIND01</span> and{" "}
          <span className="mono">BLIND02</span>.
        </p>
      </section>

      <div className="disclaimer-inline">
        <Info size={16} aria-hidden="true" />
        <span>
          <strong>No prediction model included in this stage.</strong> This framework
          validates and scores pre-existing external CSVs matching the input contract. It
          never generates predictions, imputes missing rows, or fabricates results.
        </span>
      </div>

      {/* Input & Framework Status KPIs */}
      <section className="metrics-grid" aria-label="Evaluation status summary">
        <article className="kpi-card">
          <div className="kpi-head">
            <ClipboardCheck size={16} />
            <span>INPUT FILES</span>
          </div>
          <strong>{inputs?.file_count ?? 0}</strong>
          <span className="kpi-foot mono">{status?.predictions_dir ?? "data/predictions"}</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <FileSearch size={16} />
            <span>SAVED REPORTS</span>
          </div>
          <strong>{reports.length}</strong>
          <span className="kpi-foot mono">{status?.reports_dir ?? "reports/evaluation"}</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>CALIBRATION TRUTH</span>
          </div>
          <strong className="mono" style={{ fontSize: 28 }}>
            {status?.calibration_scenario ?? "CAL01"}
          </strong>
          <span className="kpi-foot">Truth-based scoring permitted</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <span>BLIND SCENARIOS</span>
          </div>
          <strong className="mono" style={{ fontSize: 20 }}>
            {(status?.blind_scenarios ?? ["BLIND01", "BLIND02"]).join(" · ")}
          </strong>
          <span className="kpi-foot">Structural validation only</span>
        </article>
      </section>

      {/* Controls & Input Selection */}
      <section className="panel" aria-label="Evaluation runner controls">
        <div className="panel-head">
          <div>
            <span className="eyebrow">PREDICTION INPUT CONTRACT</span>
            <h3>Validate or evaluate external CSV</h3>
          </div>
          <div className="filter-bar-status">
            <span className={`scope-badge ${splitBadge.tone}`}>{splitBadge.text}</span>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => void handleRefresh()}
            >
              <RefreshCw size={13} className={loading ? "spin" : ""} /> Refresh inputs
            </button>
          </div>
        </div>

        <div className="chip-list spaced-bottom">
          {(status?.required_columns ?? []).map((col) => (
            <span key={col} className="schema-chip mono">
              {col}
            </span>
          ))}
        </div>

        {!inputs || inputs.file_count === 0 ? (
          <EmptyState
            title="No external prediction files supplied yet"
            description="Place a valid long-format CSV file inside data/predictions/ following docs/PREDICTION_INPUT_SCHEMA.md, then click Refresh inputs. No sample predictions or benchmark scores are fabricated."
          />
        ) : (
          <>
            <div className="filter-bar spaced-bottom">
              <label className="select-label">
                <span>Input CSV</span>
                <select
                  className="select-input mono"
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                >
                  {inputs.files.map((f) => (
                    <option key={f.filename} value={f.filename}>
                      {f.filename} ({formatNumber(f.size_bytes)} B)
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-label">
                <span>Scenario</span>
                <select
                  className="select-input mono"
                  value={scenarioFilter}
                  onChange={(e) => setScenarioFilter(e.target.value)}
                >
                  <option value="">All scenarios</option>
                  {(status?.valid_scenarios ?? []).map((s) => (
                    <option key={s} value={s}>
                      {s} {s === "CAL01" ? "(calibration)" : "(structural only)"}
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-label">
                <span>Checkpoint</span>
                <select
                  className="select-input mono"
                  value={cutoffFilter}
                  onChange={(e) => setCutoffFilter(e.target.value)}
                >
                  <option value="">All cutoffs</option>
                  {(status?.valid_cutoffs ?? []).map((c) => (
                    <option key={c} value={c}>
                      Step {c} ({c * 10} min)
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-label">
                <span>Target</span>
                <select
                  className="select-input mono"
                  value={targetFilter}
                  onChange={(e) => setTargetFilter(e.target.value)}
                >
                  <option value="">All targets</option>
                  {Object.entries(status?.target_horizons ?? {}).map(([tgt, hrz]) => (
                    <option key={tgt} value={tgt}>
                      {tgt} (h={hrz})
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-label">
                <span>Threshold</span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="select-input mono"
                  style={{ width: 82 }}
                />
              </label>
            </div>

            <div className="explorer-actions">
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={actionBusy || !filename}
                onClick={() => void handleValidate()}
              >
                <FileSearch size={14} /> Validate file
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={actionBusy || !filename}
                onClick={() => void handleRunEvaluation()}
              >
                <PlayCircle size={14} />{" "}
                {actionBusy ? "Processing…" : "Run evaluation & save report"}
              </button>
            </div>
          </>
        )}

        {actionError && (
          <div className="inline-error-panel compact" role="alert" style={{ marginTop: 14 }}>
            <AlertCircle size={18} aria-hidden="true" />
            <div>
              <strong>Action rejected</strong>
              <p>{actionError}</p>
            </div>
          </div>
        )}
      </section>

      {/* Split Policy Reference */}
      <section className="scenario-card-grid" aria-label="Scenario evaluation policy">
        <article className="panel">
          <div className="panel-head compact">
            <h3 className="mono">CAL01</h3>
            <span className="tag amber">Calibration evaluation</span>
          </div>
          <p className="sensor-desc">
            Evaluated against <span className="mono">data/raw/calibration_truth.csv</span>{" "}
            across matched scenario, cutoff, cell, target, and horizon keys. Truth-based
            metrics and confusion matrix are computed here only.
          </p>
        </article>
        <article className="panel">
          <div className="panel-head compact">
            <h3 className="mono">BLIND01</h3>
            <span className="tag forest">Structural validation only</span>
          </div>
          <p className="sensor-desc">
            Checks required columns, checkpoint consistency, cell coverage, probability
            bounds, and duplicate keys. Truth-based metrics are disabled.
          </p>
        </article>
        <article className="panel">
          <div className="panel-head compact">
            <h3 className="mono">BLIND02</h3>
            <span className="tag forest">Structural validation only</span>
          </div>
          <p className="sensor-desc">
            Checks required columns, checkpoint consistency, cell coverage, probability
            bounds, and duplicate keys. No hidden labels are exposed or reconstructed.
          </p>
        </article>
      </section>

      {/* Validation Checks */}
      {(validationResult || selectedReport) && (
        <section className="panel" aria-label="Prediction file validation results">
          <div className="panel-head">
            <div>
              <span className="eyebrow">CONTRACT VALIDATION</span>
              <h3>
                {(selectedReport?.input_filename ?? validationResult?.filename) || "File"}{" "}
                validation checks
              </h3>
            </div>
            <span
              className={`tag ${
                (selectedReport?.validation_status ??
                  validationResult?.validation_status) === "failed"
                  ? "terracotta"
                  : (selectedReport?.validation_status ??
                        validationResult?.validation_status) === "passed"
                    ? "forest"
                    : "amber"
              }`}
            >
              {(
                selectedReport?.validation_status ?? validationResult?.validation_status
              )?.replaceAll("_", " ")}
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Status</th>
                  <th>Count</th>
                  <th>Details</th>
                  <th>Examples</th>
                </tr>
              </thead>
              <tbody>
                {(
                  selectedReport?.validation_checks ??
                  validationResult?.checks ??
                  []
                ).map((chk) => (
                  <tr key={chk.name}>
                    <td className="strong-cell">{chk.name}</td>
                    <td>
                      <span className={`tag ${chk.passed ? "forest" : "terracotta"}`}>
                        {chk.passed ? (
                          <>
                            <CheckCircle2 size={11} /> PASS
                          </>
                        ) : (
                          <>
                            <AlertTriangle size={11} /> FAIL
                          </>
                        )}
                      </span>
                    </td>
                    <td className="mono">{formatNumber(chk.count)}</td>
                    <td>{chk.details}</td>
                    <td className="mono">
                      <span className="subtle-meta">
                        {chk.examples.length > 0 ? chk.examples.join(", ") : "—"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Selected Report Metrics & Confusion Matrix */}
      {selectedReport && (
        <section className="panel" aria-label="Evaluation report details">
          <div className="panel-head">
            <div>
              <span className="eyebrow">REPORT DETAILS · {selectedReport.report_id}</span>
              <h3>
                {selectedReport.scenario}
                {selectedReport.checkpoint !== null
                  ? ` · Step ${selectedReport.checkpoint}`
                  : ""}
                {` · ${selectedReport.target}`}
              </h3>
            </div>
            <span className="scope-badge cleaned">
              {selectedReport.evaluation_mode.replaceAll("_", " ")}
            </span>
          </div>

          {selectedReport.imbalance_note && (
            <div className="disclaimer-inline">
              <AlertTriangle size={15} aria-hidden="true" />
              <span>{selectedReport.imbalance_note}</span>
            </div>
          )}

          <div className="stats-strip spaced-bottom">
            <div>
              <span>Expected records</span>
              <strong className="mono">
                {formatNumber(selectedReport.total_expected_records)}
              </strong>
            </div>
            <div>
              <span>Valid matched (CAL01)</span>
              <strong className="mono tone-forest">
                {formatNumber(selectedReport.valid_matched_records)}
              </strong>
            </div>
            <div>
              <span>Missing records</span>
              <strong className="mono tone-amber">
                {formatNumber(selectedReport.missing_records)}
              </strong>
            </div>
            <div>
              <span>Invalid records</span>
              <strong className="mono tone-terracotta">
                {formatNumber(selectedReport.invalid_records)}
              </strong>
            </div>
            <div>
              <span>Duplicate keys</span>
              <strong className="mono">
                {formatNumber(selectedReport.duplicate_keys)}
              </strong>
            </div>
            <div>
              <span>Threshold</span>
              <strong className="mono">{selectedReport.threshold.toFixed(2)}</strong>
            </div>
          </div>

          {activeMetrics ? (
            <>
              <div className="metrics-grid spaced-bottom">
                <article className="kpi-card">
                  <div className="kpi-head">BRIER SCORE</div>
                  <strong>{fmtMetric(activeMetrics.brier_score)}</strong>
                  <span className="kpi-foot">Lower is better</span>
                </article>
                <article className="kpi-card">
                  <div className="kpi-head">LOG LOSS</div>
                  <strong>{fmtMetric(activeMetrics.log_loss)}</strong>
                  <span className="kpi-foot">Clipped [1e-15, 1-1e-15]</span>
                </article>
                <article className="kpi-card">
                  <div className="kpi-head">PRECISION / RECALL</div>
                  <strong style={{ fontSize: 24 }}>
                    {fmtMetric(activeMetrics.precision, 3)} /{" "}
                    {fmtMetric(activeMetrics.recall, 3)}
                  </strong>
                  <span className="kpi-foot">At threshold {activeMetrics.threshold}</span>
                </article>
                <article className="kpi-card">
                  <div className="kpi-head">F1 / ACCURACY</div>
                  <strong style={{ fontSize: 24 }}>
                    {fmtMetric(activeMetrics.f1_score, 3)} /{" "}
                    {fmtMetric(activeMetrics.accuracy, 3)}
                  </strong>
                  <span className="kpi-foot">
                    Pos rate:{" "}
                    {selectedReport.class_balance?.positive_rate !== null &&
                    selectedReport.class_balance?.positive_rate !== undefined
                      ? `${(selectedReport.class_balance.positive_rate * 100).toFixed(2)}%`
                      : "—"}
                  </span>
                </article>
              </div>

              <div className="split-grid">
                <div className="subpanel">
                  <div className="subsection-head">
                    <span>Confusion matrix (CAL01 matched records)</span>
                  </div>
                  <PlotlyChart
                    ariaLabel="Confusion matrix heatmap for CAL01 matched records"
                    data={confusionData}
                    height={230}
                    caption="Counts of true negatives (TN), false positives (FP), false negatives (FN), and true positives (TP) at the selected threshold."
                    layout={{ margin: { t: 18, r: 16, b: 42, l: 64 } }}
                  />
                </div>

                <div className="subpanel">
                  <div className="subsection-head">
                    <span>Class balance &amp; counts</span>
                  </div>
                  <div className="kv-list">
                    <div>
                      <span>True positives (TP)</span>
                      <strong className="mono">
                        {formatNumber(activeMetrics.confusion_matrix.tp)}
                      </strong>
                    </div>
                    <div>
                      <span>True negatives (TN)</span>
                      <strong className="mono">
                        {formatNumber(activeMetrics.confusion_matrix.tn)}
                      </strong>
                    </div>
                    <div>
                      <span>False positives (FP)</span>
                      <strong className="mono tone-amber">
                        {formatNumber(activeMetrics.confusion_matrix.fp)}
                      </strong>
                    </div>
                    <div>
                      <span>False negatives (FN)</span>
                      <strong className="mono tone-terracotta">
                        {formatNumber(activeMetrics.confusion_matrix.fn)}
                      </strong>
                    </div>
                    <div>
                      <span>Predicted positive rate</span>
                      <strong className="mono">
                        {(activeMetrics.predicted_positive_rate * 100).toFixed(2)}%
                      </strong>
                    </div>
                    <div>
                      <span>Actual positives / total</span>
                      <strong className="mono">
                        {formatNumber(selectedReport.class_balance?.positives)} /{" "}
                        {formatNumber(selectedReport.class_balance?.total)}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              compact
              title="No truth-based metrics computed"
              description="Metrics are withheld for BLIND01/BLIND02 structural validation runs and empty evaluation groups."
            />
          )}
        </section>
      )}

      {/* Missing-Record & Coverage Summary */}
      {coverageRows.length > 0 && (
        <section className="panel" aria-label="Missing record summary">
          <div className="panel-head">
            <div>
              <span className="eyebrow">CELL COVERAGE &amp; MISSINGNESS</span>
              <h3>Missing-record summary</h3>
            </div>
            <span className="panel-count mono">{coverageRows.length} GROUPS</span>
          </div>

          <PlotlyChart
            ariaLabel="Stacked bar chart of valid vs missing records per evaluation group"
            data={missingChartData}
            height={250}
            caption="Valid supplied cell records (forest green) versus missing cell records (terracotta) relative to the 4,096-cell grid."
            layout={{
              barmode: "stack",
              yaxis: { title: { text: "Records" } },
              xaxis: { tickangle: -20, automargin: true },
              margin: { t: 36, r: 16, b: 84, l: 58 },
            }}
          />

          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Split</th>
                  <th>Step</th>
                  <th>Target</th>
                  <th>Horizon</th>
                  <th>Expected</th>
                  <th>Valid</th>
                  <th>Missing</th>
                  <th>Coverage</th>
                </tr>
              </thead>
              <tbody>
                {coverageRows.map((g) => (
                  <tr key={`${g.scenario_id}-${g.cutoff_step}-${g.target}`}>
                    <td className="mono strong-cell">{g.scenario_id}</td>
                    <td>
                      <span
                        className={`tag ${g.split === "calibration" ? "amber" : "forest"}`}
                      >
                        {g.split}
                      </span>
                    </td>
                    <td className="mono">{g.cutoff_step}</td>
                    <td className="mono">{g.target}</td>
                    <td className="mono">{g.horizon_steps}</td>
                    <td className="mono">{formatNumber(g.expected_records)}</td>
                    <td className="mono tone-forest">{formatNumber(g.valid_records)}</td>
                    <td
                      className={`mono ${g.missing_records > 0 ? "tone-terracotta" : ""}`}
                    >
                      {formatNumber(g.missing_records)}
                    </td>
                    <td className="mono">{g.coverage_pct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Evaluation History */}
      <section className="panel" aria-label="Evaluation history">
        <div className="panel-head">
          <div>
            <span className="eyebrow">PERSISTED REPORTS · REPORTS/EVALUATION</span>
            <h3>Evaluation history</h3>
          </div>
          <span className="panel-count mono">{reports.length} REPORTS</span>
        </div>

        {reports.length === 0 ? (
          <EmptyState
            compact
            title="No evaluation reports saved yet"
            description="Run an evaluation on a supplied prediction file in data/predictions/ to generate a reproducible JSON report."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Report ID</th>
                  <th>Input File</th>
                  <th>Scope</th>
                  <th>Mode</th>
                  <th>Status</th>
                  <th>Matched</th>
                  <th>Missing</th>
                  <th>Brier</th>
                  <th>F1</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((rep) => (
                  <tr
                    key={rep.report_id}
                    className={`expandable-row ${
                      selectedReport?.report_id === rep.report_id ? "highlight-row" : ""
                    }`}
                    onClick={() => void handleOpenReport(rep.report_id)}
                  >
                    <td className="mono strong-cell">{rep.report_id}</td>
                    <td className="mono">{rep.input_filename}</td>
                    <td className="mono">
                      {rep.scenario}
                      {rep.checkpoint !== null ? ` S${rep.checkpoint}` : ""} · {rep.target}
                    </td>
                    <td className="mono">{rep.evaluation_mode}</td>
                    <td>
                      <span
                        className={`tag ${
                          rep.validation_status === "passed"
                            ? "forest"
                            : rep.validation_status === "failed"
                              ? "terracotta"
                              : "amber"
                        }`}
                      >
                        {rep.validation_status}
                      </span>
                    </td>
                    <td className="mono">{formatNumber(rep.valid_matched_records)}</td>
                    <td className="mono">{formatNumber(rep.missing_records)}</td>
                    <td className="mono">{fmtMetric(rep.brier_score)}</td>
                    <td className="mono">{fmtMetric(rep.f1_score, 3)}</td>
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
