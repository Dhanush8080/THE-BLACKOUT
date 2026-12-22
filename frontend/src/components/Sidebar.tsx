import { NAV_ITEMS } from "../navigation";
import type { DatasetStatus, SectionId } from "../types/api";

interface SidebarProps {
  activeSection: SectionId;
  onSelectSection: (section: SectionId) => void;
  status: DatasetStatus | null;
  hasQualityWarning: boolean;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  status,
  hasQualityWarning,
}: SidebarProps) {
  const isReady = status?.status === "ready";
  const statusLabel = !status
    ? "CONNECTING"
    : hasQualityWarning
      ? "PARTIAL DATA MODE"
      : isReady
        ? "LOCAL BENCHMARK READY"
        : "MANIFEST INCOMPLETE";

  const dotClass = !status
    ? "status-dot muted"
    : hasQualityWarning || !isReady
      ? "status-dot warn"
      : "status-dot";

  return (
    <aside className="sidebar" aria-label="Workspace navigation">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          B
        </div>
        <div className="brand-text">
          <h2>BLACKOUT</h2>
          <span>BENCHMARK CONSOLE</span>
        </div>
      </div>

      <div className="nav-label">SECTIONS</div>

      <nav>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${isActive ? "active" : ""}`}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectSection(item.id)}
            >
              <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
              <span className="nav-item-text">
                <strong>{item.label}</strong>
                <small>{item.shortDesc}</small>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-status-line">
          <span className={dotClass} aria-hidden="true" />
          <span>{statusLabel}</span>
        </div>
        <p>
          Synthetic benchmark inspection &amp; reporting.
          {status
            ? ` ${status.files_found}/${status.files_expected} manifest files.`
            : " Read-only API workspace."}
        </p>
      </div>
    </aside>
  );
}
