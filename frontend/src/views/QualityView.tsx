import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { fetchQualityAnalytics } from "../api/client";
import { PlotlyChart } from "../components/PlotlyChart";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { EmptyState } from "../components/StateViews";
import type { QualityAnalyticsResponse } from "../types/api";
import { formatNumber } from "../utils/format";

export function QualityView() {
  const [analytics, setAnalytics] = useState<QualityAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSuite, setExpandedSuite] = useState<string | null>("dataset_inspection");
  const [invalidScopeFilter, setInvalidScopeFilter] = useState<"all" | "raw" | "cleaned">("all");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const result = await fetchQualityAnalytics(controller.signal);
        setAnalytics(result);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load quality analytics from /api/analytics/quality.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => controller.abort();
  }, []);

  const handleRetry = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchQualityAnalytics();
      setAnalytics(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load quality analytics from /api/analytics/quality.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const duplicateChartData = useMemo(() => {
    if (!analytics) return [];
    const items = analytics.datasets;
    return [
      {
        type: "bar" as const,
        name: "Raw exact duplicates",
        x: items.map((d) => d.label),
        y: items.map((d) => d.raw.exact_duplicate_rows),
        marker: { color: EDITORIAL_COLORS.terracotta },
      },
      {
        type: "bar" as const,
        name: "Cleaned exact duplicates",
        x: items.map((d) => d.label),
        y: items.map((d) => (d.cleaned ? d.cleaned.exact_duplicate_rows : 0)),
        marker: { color: EDITORIAL_COLORS.forestMid },
      },
    ];
  }, [analytics]);

  const missingChartData = useMemo(() => {
    if (!analytics) return [];
    const items = analytics.datasets.filter((d) => d.raw.missing_total !== null);
    return [
      {
        type: "bar" as const,
        name: "Raw missing cells",
        x: items.map((d) => d.label),
        y: items.map((d) => d.raw.missing_total ?? 0),
        marker: { color: EDITORIAL_COLORS.amber },
      },
      {
        type: "bar" as const,
        name: "Cleaned missing cells",
        x: items.map((d) => d.label),
        y: items.map((d) => (d.cleaned ? d.cleaned.missing_total ?? 0 : null)),
        marker: { color: EDITORIAL_COLORS.forestMid },
      },
    ];
  }, [analytics]);

  const filteredInvalidChecks = useMemo(() => {
    if (!analytics) return [];
    if (invalidScopeFilter === "all") return analytics.invalid_checks;
    return analytics.invalid_checks.filter((c) => c.scope === invalidScopeFilter);
  }, [analytics, invalidScopeFilter]);

  if (loading && !analytics) {
    return (
      <div className="view-stack" role="status" aria-live="polite">
        <div className="skeleton-card hero" />
        <div className="metrics-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="skeleton-card kpi" key={i} />
          ))}
        </div>
        <div className="split-grid">
          <div className="skeleton-card panel" />
          <div className="skeleton-card panel" />
        </div>
      </div>
    );
  }

  if (error && !analytics) {
    return (
      <div className="panel inline-error-panel" role="alert">
        <AlertCircle size={22} aria-hidden="true" />
        <div>
          <strong>Unable to load Data Quality analytics</strong>
          <p>{error}</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => void handleRetry()}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="panel">
        <EmptyState
          title="No quality analytics returned"
          description="Verify that /api/analytics/quality is reachable and dataset files exist."
        />
      </div>
    );
  }

  const { summary, datasets, validation_suites } = analytics;

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Side-by-side quality audit distinguishing{" "}
          <span className="scope-badge raw">RAW</span> supplied CSV statistics from{" "}
          <span className="scope-badge cleaned">CLEANED</span> deduplicated outputs, plus
          sentinel <span className="mono">-999</span> checks, out-of-range domain audits,
          and validation report pass/fail results.
        </p>
      </section>

      <section className="metrics-grid" aria-label="Quality summary KPIs">
        <article className="kpi-card">
          <div className="kpi-head">
            <AlertTriangle size={16} />
            <span>RAW MISSING CELLS</span>
          </div>
          <strong>{formatNumber(summary.raw_missing_total_csv)}</strong>
          <span className="kpi-foot">Across raw CSV tables (excl. checkpoints)</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <AlertCircle size={16} />
            <span>DUPLICATES CLEANED</span>
          </div>
          <strong>
            {formatNumber(
              summary.checkpoints_duplicates_removed +
                summary.reference_duplicates_removed,
            )}
          </strong>
          <span className="kpi-foot">
            {formatNumber(summary.checkpoints_duplicates_removed)} checkpoint ·{" "}
            {formatNumber(summary.reference_duplicates_removed)} reference
          </span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <AlertTriangle size={16} />
            <span>SENTINEL &amp; INVALID (RAW)</span>
          </div>
          <strong className="tone-terracotta">
            {formatNumber(summary.sentinel_and_invalid_total_raw)}
          </strong>
          <span className="kpi-foot">-999 sentinels &amp; out-of-range values</span>
        </article>

        <article className="kpi-card">
          <div className="kpi-head">
            <ShieldCheck size={16} />
            <span>VALIDATION CHECKS</span>
          </div>
          <strong>
            {summary.validation_passed}
            <small> / {summary.validation_total}</small>
          </strong>
          <span className="kpi-foot">
            {summary.validation_failed} failed across {validation_suites.length} suites
          </span>
        </article>
      </section>

      <section className="split-grid" aria-label="Duplicate and missing-value comparison charts">
        <article className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">RAW VS CLEANED · DEDUPLICATION</span>
              <h3>Exact duplicate rows</h3>
            </div>
            <span className="scope-badge cleaned">PLOTLY</span>
          </div>
          <PlotlyChart
            ariaLabel="Grouped bar chart comparing raw and cleaned exact duplicate row counts"
            data={duplicateChartData}
            height={270}
            caption="Exact duplicate rows removed by cleaning pipelines across core reference tables and the 30 processed checkpoint slices. Raw streams remain unmodified."
            layout={{
              barmode: "group",
              yaxis: { title: { text: "Duplicate rows" }, automargin: true },
              xaxis: { tickangle: -20, automargin: true },
              margin: { t: 36, r: 16, b: 78, l: 74 },
            }}
          />
        </article>

        <article className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">RAW VS CLEANED · COMPLETENESS</span>
              <h3>Missing-value counts</h3>
            </div>
            <span className="scope-badge raw">CSV AUDIT</span>
          </div>
          <PlotlyChart
            ariaLabel="Grouped bar chart comparing raw and cleaned missing value counts"
            data={missingChartData}
            height={270}
            caption="Missing (null) cells before and after duplicate removal. Values are intentionally preserved rather than imputed so benchmark missingness stays auditable."
            layout={{
              barmode: "group",
              yaxis: { title: { text: "Missing cells" }, automargin: true },
              xaxis: { tickangle: -20, automargin: true },
              margin: { t: 36, r: 16, b: 78, l: 74 },
            }}
          />
        </article>
      </section>

      <section className="panel" aria-label="Raw vs cleaned dataset comparison table">
        <div className="panel-head">
          <div>
            <span className="eyebrow">DATASET INTEGRITY MATRIX</span>
            <h3>Raw vs. cleaned statistics</h3>
          </div>
          <span className="panel-count mono">{datasets.length} DATASETS</span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Dataset</th>
                <th>Raw Rows</th>
                <th>Cleaned Rows</th>
                <th>Raw Duplicates</th>
                <th>Cleaned Duplicates</th>
                <th>Raw Missing</th>
                <th>Cleaned Missing</th>
                <th>Raw Sentinels (-999)</th>
              </tr>
            </thead>
            <tbody>
              {datasets.map((ds) => {
                const rawMissDetail = Object.entries(ds.raw.missing_values)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(", ");
                const cleanMissDetail = ds.cleaned
                  ? Object.entries(ds.cleaned.missing_values)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(", ")
                  : "";
                return (
                  <tr key={ds.key}>
                    <td>
                      <strong className="strong-cell">{ds.label}</strong>
                      <span className="cell-subtext">{ds.note}</span>
                    </td>
                    <td className="mono">{formatNumber(ds.raw.rows)}</td>
                    <td className="mono">
                      {ds.cleaned ? formatNumber(ds.cleaned.rows) : (
                        <span className="subtle-meta">Per-cutoff slices</span>
                      )}
                    </td>
                    <td className="mono tone-terracotta">
                      {formatNumber(ds.raw.exact_duplicate_rows)}
                    </td>
                    <td className="mono tone-forest">
                      {ds.cleaned ? formatNumber(ds.cleaned.exact_duplicate_rows) : "—"}
                    </td>
                    <td>
                      <span className="mono">
                        {ds.raw.missing_total !== null
                          ? formatNumber(ds.raw.missing_total)
                          : "—"}
                      </span>
                      {rawMissDetail && (
                        <span className="cell-subtext mono">{rawMissDetail}</span>
                      )}
                    </td>
                    <td>
                      <span className="mono">
                        {ds.cleaned && ds.cleaned.missing_total !== null
                          ? formatNumber(ds.cleaned.missing_total)
                          : "—"}
                      </span>
                      {cleanMissDetail && (
                        <span className="cell-subtext mono">{cleanMissDetail}</span>
                      )}
                    </td>
                    <td
                      className={`mono ${
                        (ds.raw.sentinel_total ?? 0) > 0 ? "tone-amber" : ""
                      }`}
                    >
                      {ds.raw.sentinel_total !== null
                        ? formatNumber(ds.raw.sentinel_total)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" aria-label="Sentinel and invalid value audit">
        <div className="panel-head">
          <div>
            <span className="eyebrow">ANOMALY &amp; SENTINEL INSPECTION</span>
            <h3>Invalid &amp; -999 sentinel values</h3>
          </div>
          <div className="filter-pills" role="group" aria-label="Filter invalid checks by scope">
            {(["all", "raw", "cleaned"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`pill-btn ${invalidScopeFilter === mode ? "active" : ""}`}
                onClick={() => setInvalidScopeFilter(mode)}
              >
                {mode === "all" ? "All scopes" : mode.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <p className="panel-note">
          Computed directly (read-only) from supplied CSV columns to complement{" "}
          <span className="mono">reports/dataset_inspection.json</span> and{" "}
          <span className="mono">reports/reference_data_audit.json</span>. Sentinel values
          are preserved unmodified in the original files.
        </p>

        {filteredInvalidChecks.length === 0 ? (
          <EmptyState
            compact
            title="No checks match this scope"
            description="Select another scope filter."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Scope</th>
                  <th>Column</th>
                  <th>Rule</th>
                  <th>Count Found</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvalidChecks.map((check, i) => (
                  <tr key={`${check.dataset}-${check.scope}-${check.column}-${i}`}>
                    <td className="mono strong-cell">{check.dataset}</td>
                    <td>
                      <span className={`scope-badge ${check.scope}`}>
                        {check.scope.toUpperCase()}
                      </span>
                    </td>
                    <td className="mono">{check.column}</td>
                    <td>{check.rule}</td>
                    <td
                      className={`mono ${
                        check.count > 0 ? "tone-terracotta" : "tone-forest"
                      }`}
                    >
                      {formatNumber(check.count)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel" aria-label="Validation suites and pass/fail checks">
        <div className="panel-head">
          <div>
            <span className="eyebrow">REPORTED VALIDATION SUITES</span>
            <h3>Pass / fail check details</h3>
          </div>
          <span className="panel-count mono">
            {summary.validation_passed} PASSED · {summary.validation_failed} FAILED
          </span>
        </div>

        <div className="inventory-list">
          {validation_suites.map((suite) => {
            const isOpen = expandedSuite === suite.key;
            return (
              <article className={`inventory-card ${isOpen ? "open" : ""}`} key={suite.key}>
                <button
                  type="button"
                  className="inventory-card-head"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedSuite(isOpen ? null : suite.key)}
                >
                  <span className="inventory-chevron" aria-hidden="true">
                    {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                  <span
                    className={`inventory-status-icon ${
                      suite.failed === 0 ? "forest" : "terracotta"
                    }`}
                  >
                    <CheckCircle2 size={17} />
                  </span>
                  <span className="inventory-card-title">
                    <strong>{suite.label}</strong>
                    <small className="mono">{suite.source_report}</small>
                  </span>
                  <span className="inventory-card-meta">
                    <span className={`scope-badge ${suite.scope}`}>
                      {suite.scope.toUpperCase()}
                    </span>
                    <span
                      className={`tag ${suite.failed === 0 ? "forest" : "terracotta"}`}
                    >
                      {suite.passed}/{suite.total} passed
                    </span>
                  </span>
                </button>

                {isOpen && (
                  <div className="inventory-card-body">
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Check</th>
                            <th>Status</th>
                            <th>Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {suite.items.map((item, idx) => (
                            <tr key={`${suite.key}-${idx}`}>
                              <td className="mono">{item.name}</td>
                              <td>
                                <span
                                  className={`tag ${item.passed ? "forest" : "terracotta"}`}
                                >
                                  {item.passed ? "PASS" : "FAIL"}
                                </span>
                              </td>
                              <td className="mono">
                                <span className="subtle-meta">{item.details}</span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
