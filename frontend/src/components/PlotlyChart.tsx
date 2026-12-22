import Plotly from "plotly.js/dist/plotly-basic.min.js";
import createPlotlyComponent from "react-plotly.js/factory";
import type { Config, Data, Layout } from "plotly.js";
import { EDITORIAL_COLORS } from "../utils/chartTheme";
import { EmptyState } from "./StateViews";

const Plot = createPlotlyComponent(Plotly);

interface PlotlyChartProps {
  data: Data[];
  layout?: Partial<Layout>;
  config?: Partial<Config>;
  height?: number;
  ariaLabel: string;
  caption?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function PlotlyChart({
  data,
  layout,
  config,
  height = 280,
  ariaLabel,
  caption,
  emptyTitle = "No chart data available",
  emptyDescription = "Adjust active filters to display records.",
}: PlotlyChartProps) {
  if (!data || data.length === 0) {
    return (
      <EmptyState
        compact
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  const mergedLayout: Partial<Layout> = {
    autosize: true,
    height,
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(0,0,0,0)",
    font: {
      family: "DM Sans, -apple-system, BlinkMacSystemFont, sans-serif",
      color: EDITORIAL_COLORS.ink,
      size: 11.5,
    },
    margin: {
      t: 24,
      r: 16,
      b: 44,
      l: 52,
      ...(layout?.margin ?? {}),
    },
    colorway: [
      EDITORIAL_COLORS.forestMid,
      EDITORIAL_COLORS.amber,
      EDITORIAL_COLORS.terracotta,
      EDITORIAL_COLORS.forestLight,
      EDITORIAL_COLORS.neutral,
    ],
    hoverlabel: {
      bgcolor: EDITORIAL_COLORS.forest,
      bordercolor: EDITORIAL_COLORS.forest,
      font: {
        family: "IBM Plex Mono, ui-monospace, monospace",
        size: 11,
        color: "#faf8f3",
      },
    },
    legend: {
      orientation: "h",
      yanchor: "bottom",
      y: 1.03,
      xanchor: "left",
      x: 0,
      font: { size: 11, color: EDITORIAL_COLORS.inkMuted },
      ...(layout?.legend ?? {}),
    },
    ...layout,
    xaxis: {
      automargin: true,
      gridcolor: EDITORIAL_COLORS.ivoryRule,
      linecolor: EDITORIAL_COLORS.ivoryRule,
      title: { standoff: 8, ...(layout?.xaxis?.title ?? {}) },
      tickfont: {
        family: "Cascadia Mono, Consolas, ui-monospace, monospace",
        size: 10.5,
        color: EDITORIAL_COLORS.inkMuted,
      },
      zeroline: false,
      ...(layout?.xaxis ?? {}),
    },
    yaxis: {
      automargin: true,
      gridcolor: EDITORIAL_COLORS.ivoryRule,
      linecolor: "rgba(0,0,0,0)",
      title: { standoff: 8, ...(layout?.yaxis?.title ?? {}) },
      tickfont: {
        family: "Cascadia Mono, Consolas, ui-monospace, monospace",
        size: 10.5,
        color: EDITORIAL_COLORS.inkMuted,
      },
      zeroline: true,
      zerolinecolor: EDITORIAL_COLORS.ivoryRule,
      ...(layout?.yaxis ?? {}),
    },
  };

  const mergedConfig: Partial<Config> = {
    displaylogo: false,
    responsive: true,
    modeBarButtonsToRemove: [
      "lasso2d",
      "select2d",
      "toggleSpikelines",
      "hoverClosestCartesian",
      "hoverCompareCartesian",
      "autoScale2d",
    ],
    ...config,
  };

  return (
    <figure className="plotly-figure" aria-label={ariaLabel}>
      <div className="plotly-container" style={{ minHeight: height }}>
        <Plot
          data={data}
          layout={mergedLayout}
          config={mergedConfig}
          useResizeHandler
          style={{ width: "100%", height: `${height}px` }}
        />
      </div>
      {caption && <figcaption className="chart-caption">{caption}</figcaption>}
    </figure>
  );
}
