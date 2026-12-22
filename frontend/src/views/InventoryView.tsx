import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Search,
} from "lucide-react";
import { EmptyState } from "../components/StateViews";
import type { DashboardData } from "../types/api";
import { formatNumber, humanizeKey, sumRecordValues } from "../utils/format";

interface InventoryViewProps {
  data: DashboardData;
}

type FilterMode = "all" | "missing" | "clean";
type SortMode = "name" | "rows_desc" | "missing_desc";

export function InventoryView({ data }: InventoryViewProps) {
  const { files, status, quality } = data;
  const [query, setQuery] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [sortMode, setSortMode] = useState<SortMode>("name");
  const [expandedFile, setExpandedFile] = useState<string | null>(null);

  const inspectionFiles = quality?.dataset_inspection?.files ?? {};

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = Object.entries(files).map(([name, entry]) => {
      const missingTotal = sumRecordValues(entry.missing_values);
      return {
        name,
        entry,
        missingTotal,
        colCount: entry.columns?.length ?? 0,
      };
    });

    const filtered = list.filter((item) => {
      if (filterMode === "missing" && item.missingTotal === 0) return false;
      if (filterMode === "clean" && item.missingTotal > 0) return false;
      if (!q) return true;
      const inName = item.name.toLowerCase().includes(q) || humanizeKey(item.name).toLowerCase().includes(q);
      const inCols = (item.entry.columns ?? []).some((c) => c.toLowerCase().includes(q));
      return inName || inCols;
    });

    filtered.sort((a, b) => {
      if (sortMode === "rows_desc") return (b.entry.rows ?? 0) - (a.entry.rows ?? 0);
      if (sortMode === "missing_desc") return b.missingTotal - a.missingTotal;
      return a.name.localeCompare(b.name);
    });

    return filtered;
  }, [files, query, filterMode, sortMode]);

  const allEntries = Object.values(files);
  const totalRows = allEntries.reduce((acc, f) => acc + (f.rows ?? 0), 0);
  const totalMissing = allEntries.reduce(
    (acc, f) => acc + sumRecordValues(f.missing_values),
    0,
  );
  const totalColumns = allEntries.reduce(
    (acc, f) => acc + (f.columns?.length ?? 0),
    0,
  );

  return (
    <div className="view-stack">
      <section className="section-lead">
        <p>
          Complete manifest registry from <span className="mono">dataset_manifest.json</span>{" "}
          alongside raw file inspection metrics (exact duplicates, duplicate packet IDs,
          and sentinel <span className="mono">-999</span> counts).
        </p>
      </section>

      <section className="panel">
        <div className="audit-tiles">
          <div className="audit-tile">
            <span className="audit-tile-label">Verified Files</span>
            <strong className="mono">
              {status.files_found} / {status.files_expected}
            </strong>
            <span
              className={`inline-status ${
                status.files_found === status.files_expected ? "forest" : "terracotta"
              }`}
            >
              Manifest completeness
            </span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Indexed Records</span>
            <strong className="mono">{formatNumber(totalRows)}</strong>
            <span className="inline-status forest">Across all manifest entries</span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Missing Cells</span>
            <strong className="mono">{formatNumber(totalMissing)}</strong>
            <span
              className={`inline-status ${totalMissing > 0 ? "terracotta" : "forest"}`}
            >
              {allEntries.filter((f) => sumRecordValues(f.missing_values) > 0).length} files
              with nulls
            </span>
          </div>
          <div className="audit-tile">
            <span className="audit-tile-label">Schema Columns</span>
            <strong className="mono">{formatNumber(totalColumns)}</strong>
            <span className="inline-status amber">Total registered fields</span>
          </div>
        </div>
      </section>

      <section className="panel" aria-label="Manifest file inventory">
        <div className="inventory-toolbar">
          <label className="search-field wide" aria-label="Search files or column names">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search dataset name or column (e.g. fuel_moisture, cell_id)…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>

          <div className="toolbar-controls">
            <div className="filter-pills" role="group" aria-label="Filter by missing values">
              <button
                type="button"
                className={`pill-btn ${filterMode === "all" ? "active" : ""}`}
                onClick={() => setFilterMode("all")}
              >
                All
              </button>
              <button
                type="button"
                className={`pill-btn ${filterMode === "missing" ? "active" : ""}`}
                onClick={() => setFilterMode("missing")}
              >
                Has missing
              </button>
              <button
                type="button"
                className={`pill-btn ${filterMode === "clean" ? "active" : ""}`}
                onClick={() => setFilterMode("clean")}
              >
                Complete
              </button>
            </div>

            <select
              className="select-input"
              aria-label="Sort inventory"
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="rows_desc">Sort: Most rows</option>
              <option value="missing_desc">Sort: Most missing</option>
            </select>
          </div>
        </div>

        {entries.length === 0 ? (
          <EmptyState
            compact
            title="No matching dataset entries"
            description="Adjust your search query or missing-value filter."
          />
        ) : (
          <div className="inventory-list">
            {entries.map(({ name, entry, missingTotal, colCount }) => {
              const isOpen = expandedFile === name;
              const missingEntries = Object.entries(entry.missing_values ?? {});

              return (
                <article
                  className={`inventory-card ${isOpen ? "open" : ""}`}
                  key={name}
                >
                  <button
                    type="button"
                    className="inventory-card-head"
                    aria-expanded={isOpen}
                    onClick={() => setExpandedFile(isOpen ? null : name)}
                  >
                    <span className="inventory-chevron" aria-hidden="true">
                      {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                    </span>
                    <span
                      className={`inventory-status-icon ${
                        entry.exists ? "forest" : "terracotta"
                      }`}
                      aria-hidden="true"
                    >
                      {entry.exists ? (
                        <CheckCircle2 size={17} />
                      ) : (
                        <AlertTriangle size={17} />
                      )}
                    </span>
                    <span className="inventory-card-title">
                      <strong>{humanizeKey(name)}</strong>
                      <small className="mono">{name}</small>
                    </span>
                    <span className="inventory-card-meta">
                      <span className="mono">
                        {entry.exists ? `${formatNumber(entry.rows)} rows` : "Unavailable"}
                      </span>
                      <span className="mono subtle-meta">{colCount} cols</span>
                      <span
                        className={`tag ${
                          !entry.exists || missingTotal > 0 ? "terracotta" : "forest"
                        }`}
                      >
                        {!entry.exists
                          ? "Missing file"
                          : missingTotal > 0
                            ? `${formatNumber(missingTotal)} nulls`
                            : "No nulls"}
                      </span>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="inventory-card-body">
                      <div className="schema-section">
                        <span className="eyebrow">COLUMNS ({colCount})</span>
                        <div className="chip-list">
                          {(entry.columns ?? []).map((col) => {
                            const nullCount = entry.missing_values?.[col] ?? 0;
                            return (
                              <span
                                key={col}
                                className={`schema-chip mono ${
                                  nullCount > 0 ? "has-null" : ""
                                }`}
                              >
                                {col}
                                {nullCount > 0 && (
                                  <small>{formatNumber(nullCount)} null</small>
                                )}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {missingEntries.length > 0 && (
                        <div className="schema-section">
                          <span className="eyebrow">MISSING VALUE BREAKDOWN</span>
                          <div className="missing-list">
                            {missingEntries.map(([col, cnt]) => (
                              <div className="missing-row" key={col}>
                                <span className="mono">{col}</span>
                                <span className="mono tone-terracotta">
                                  {formatNumber(cnt)} missing
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel" aria-label="Raw file inspection matrix">
        <div className="panel-head">
          <div>
            <span className="eyebrow">PRE-CLEANING INSPECTION REPORT</span>
            <h3>Raw dataset audit matrix</h3>
          </div>
          <span className="panel-count mono">
            {Object.keys(inspectionFiles).length} FILES INSPECTED
          </span>
        </div>

        {Object.keys(inspectionFiles).length === 0 ? (
          <EmptyState
            compact
            title="Inspection report unavailable"
            description="Connect to /api/quality to view raw duplicate counts and sentinel audits."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File Key</th>
                  <th>Raw Path</th>
                  <th>Raw Rows</th>
                  <th>Exact Duplicates</th>
                  <th>Duplicate Packet IDs</th>
                  <th>Sentinel (-999)</th>
                  <th>Missing Columns</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(inspectionFiles).map(([key, info]) => {
                  const sentinelCount = sumRecordValues(info.sentinel_values);
                  return (
                    <tr key={key}>
                      <td className="strong-cell">{humanizeKey(key)}</td>
                      <td className="mono">{info.path}</td>
                      <td className="mono">{formatNumber(info.rows)}</td>
                      <td
                        className={`mono ${
                          info.exact_duplicate_rows > 0 ? "tone-amber" : ""
                        }`}
                      >
                        {formatNumber(info.exact_duplicate_rows)}
                      </td>
                      <td className="mono">
                        {info.duplicate_packet_ids !== undefined
                          ? formatNumber(info.duplicate_packet_ids)
                          : "—"}
                      </td>
                      <td
                        className={`mono ${sentinelCount > 0 ? "tone-terracotta" : ""}`}
                      >
                        {info.sentinel_values ? formatNumber(sentinelCount) : "—"}
                      </td>
                      <td>
                        <span
                          className={`tag ${
                            info.missing_expected_columns.length === 0
                              ? "forest"
                              : "terracotta"
                          }`}
                        >
                          {info.missing_expected_columns.length === 0
                            ? "All present"
                            : info.missing_expected_columns.join(", ")}
                        </span>
                      </td>
                    </tr>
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
