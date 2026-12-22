import { AlertCircle, AlertTriangle, Inbox, RefreshCw } from "lucide-react";
import { API_BASE_URL } from "../api/client";
import type { EndpointError } from "../types/api";

export function LoadingShell() {
  return (
    <div className="loading-shell" role="status" aria-live="polite">
      <aside className="sidebar skeleton-sidebar" aria-hidden="true">
        <div className="brand">
          <div className="brand-mark">B</div>
          <div className="brand-text">
            <h2>BLACKOUT</h2>
            <span>BENCHMARK CONSOLE</span>
          </div>
        </div>
        <div className="skeleton-nav">
          {Array.from({ length: 5 }).map((_, i) => (
            <div className="skeleton-line dark" key={i} />
          ))}
        </div>
      </aside>

      <main className="main-content">
        <div className="skeleton-topbar">
          <div>
            <div className="skeleton-line w-40" />
            <div className="skeleton-line lg w-64" />
          </div>
          <div className="skeleton-pill" />
        </div>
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
        <p className="loading-caption">
          Connecting to local benchmark API at <span className="mono">{API_BASE_URL}</span>…
        </p>
      </main>
    </div>
  );
}

interface ErrorScreenProps {
  errors: EndpointError[];
  onRetry: () => void;
  retrying: boolean;
}

export function ErrorScreen({ errors, onRetry, retrying }: ErrorScreenProps) {
  return (
    <main className="error-screen" role="alert">
      <div className="error-card">
        <div className="error-icon-wrap" aria-hidden="true">
          <AlertCircle size={26} />
        </div>
        <span className="eyebrow">CONNECTION UNAVAILABLE</span>
        <h1>Unable to load benchmark data</h1>
        <p className="error-lead">
          The frontend could not reach one or more required FastAPI endpoints at{" "}
          <span className="mono">{API_BASE_URL}</span>. Verify that the backend server is
          running and try again.
        </p>

        {errors.length > 0 && (
          <div className="error-details">
            <div className="error-details-title">Failed endpoints</div>
            <ul>
              {errors.map((err) => (
                <li key={err.endpoint}>
                  <span className="mono">{err.endpoint}</span>
                  <span>{err.message}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="error-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={onRetry}
            disabled={retrying}
          >
            <RefreshCw size={15} className={retrying ? "spin" : ""} />
            {retrying ? "Retrying…" : "Retry connection"}
          </button>
        </div>
      </div>
    </main>
  );
}

interface PartialWarningBannerProps {
  warnings: EndpointError[];
  onRetry: () => void;
}

export function PartialWarningBanner({
  warnings,
  onRetry,
}: PartialWarningBannerProps) {
  if (warnings.length === 0) return null;

  return (
    <div className="warning-banner" role="status">
      <AlertTriangle size={17} aria-hidden="true" />
      <div className="warning-banner-body">
        <strong>Partial data loaded.</strong> Some extended report endpoints could not be
        retrieved:{" "}
        {warnings.map((w, i) => (
          <span key={w.endpoint}>
            {i > 0 ? ", " : ""}
            <span className="mono">{w.endpoint}</span> ({w.message})
          </span>
        ))}
        .
      </div>
      <button type="button" className="btn-ghost-sm" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  compact = false,
}: EmptyStateProps) {
  return (
    <div className={`empty-state ${compact ? "compact" : ""}`}>
      <Inbox size={compact ? 18 : 24} aria-hidden="true" />
      <div>
        <strong>{title}</strong>
        <p>{description}</p>
      </div>
    </div>
  );
}
