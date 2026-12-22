import { formatNumber, formatPercent } from "../utils/format";

export type BarTone = "forest" | "amber" | "terracotta" | "neutral";

interface MetricBarProps {
  label: string;
  value: number;
  total: number;
  sublabel?: string;
  tone?: BarTone;
  monoLabel?: boolean;
}

export function MetricBar({
  label,
  value,
  total,
  sublabel,
  tone = "forest",
  monoLabel = false,
}: MetricBarProps) {
  const pct = total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;

  return (
    <div className="metric-bar-row">
      <div className="metric-bar-head">
        <span className={monoLabel ? "metric-bar-label mono" : "metric-bar-label"}>
          {label}
        </span>
        <span className="metric-bar-value mono">
          {formatNumber(value)}
          <small> ({formatPercent(value, total)})</small>
        </span>
      </div>
      <div className="metric-bar-track" aria-hidden="true">
        <div
          className={`metric-bar-fill ${tone}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {sublabel && <span className="metric-bar-sub">{sublabel}</span>}
    </div>
  );
}

interface DistributionSegment {
  label: string;
  value: number;
  tone: BarTone;
}

interface SegmentedBarProps {
  segments: DistributionSegment[];
  showLegend?: boolean;
}

export function SegmentedBar({
  segments,
  showLegend = true,
}: SegmentedBarProps) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  if (total <= 0) return null;

  return (
    <div className="segmented-bar-wrap">
      <div className="segmented-bar" role="img" aria-label="Distribution breakdown">
        {segments.map((seg) => {
          const width = (seg.value / total) * 100;
          return (
            <div
              key={seg.label}
              className={`segmented-slice ${seg.tone}`}
              style={{ width: `${width}%` }}
              title={`${seg.label}: ${formatNumber(seg.value)} (${formatPercent(seg.value, total)})`}
            />
          );
        })}
      </div>
      {showLegend && (
        <div className="segmented-legend">
          {segments.map((seg) => (
            <span className="legend-item" key={seg.label}>
              <span className={`legend-dot ${seg.tone}`} aria-hidden="true" />
              <span className="legend-label">{seg.label}</span>
              <span className="legend-val mono">
                {formatNumber(seg.value)} ({formatPercent(seg.value, total)})
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

interface ColumnBarChartProps {
  data: Array<{ label: string; value: number; hint?: string }>;
  tone?: BarTone;
  ariaLabel: string;
  height?: number;
}

export function ColumnBarChart({
  data,
  tone = "forest",
  ariaLabel,
  height = 148,
}: ColumnBarChartProps) {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div
      className="column-chart"
      style={{ ["--chart-h" as string]: `${height}px` }}
      role="img"
      aria-label={ariaLabel}
    >
      {data.map((item) => {
        const pct = (item.value / maxVal) * 100;
        return (
          <div className="column-chart-item" key={item.label}>
            <span className="column-chart-count mono">
              {item.value > 0 ? formatNumber(item.value) : "0"}
            </span>
            <div className="column-chart-track">
              <div
                className={`column-chart-bar ${tone}`}
                style={{ height: `${Math.max(item.value > 0 ? 3 : 0, pct)}%` }}
                title={`${item.hint ?? item.label}: ${formatNumber(item.value)}`}
              />
            </div>
            <span className="column-chart-label mono">{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}
