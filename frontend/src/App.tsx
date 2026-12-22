import { useCallback, useEffect, useState } from "react";
import { RefreshCw, WifiOff } from "lucide-react";
import { loadDashboardData } from "./api/client";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Sidebar } from "./components/Sidebar";
import { NAV_ITEMS } from "./navigation";
import {
  ErrorScreen,
  LoadingShell,
  PartialWarningBanner,
} from "./components/StateViews";
import type { DashboardData, EndpointError, SectionId } from "./types/api";
import { CheckpointsView } from "./views/CheckpointsView";
import { InventoryView } from "./views/InventoryView";
import { OverviewView } from "./views/OverviewView";
import { QualityView } from "./views/QualityView";
import { ScenariosView } from "./views/ScenariosView";
import { SensorsView } from "./views/SensorsView";
import "./App.css";

const VALID_SECTIONS = new Set<SectionId>([
  "overview",
  "sensors",
  "quality",
  "scenarios",
  "checkpoints",
  "inventory",
]);

function readSectionFromHash(): SectionId {
  const raw = window.location.hash.replace(/^#\/?/, "").toLowerCase();
  if (VALID_SECTIONS.has(raw as SectionId)) {
    return raw as SectionId;
  }
  return "overview";
}

function App() {
  const [activeSection, setActiveSection] = useState<SectionId>(readSectionFromHash);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errors, setErrors] = useState<EndpointError[]>([]);
  const [isOffline, setIsOffline] = useState<boolean>(
    () => typeof navigator !== "undefined" && !navigator.onLine,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchInitial() {
      try {
        const result = await loadDashboardData(controller.signal);
        if (result.data) {
          setData(result.data);
          setErrors([]);
        } else {
          setErrors(result.errors);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrors([
          {
            endpoint: "API",
            message: "Unable to connect to the FastAPI backend.",
          },
        ]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchInitial();

    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      setActiveSection(readSectionFromHash());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleSelectSection = useCallback((section: SectionId) => {
    setActiveSection(section);
    const targetHash = `#${section}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = section;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const result = await loadDashboardData();
      if (result.data) {
        setData(result.data);
        setErrors([]);
      } else {
        setErrors(result.errors);
      }
    } catch {
      setErrors([
        {
          endpoint: "API",
          message: "Unable to connect to the FastAPI backend.",
        },
      ]);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  if (loading && !data) {
    return <LoadingShell />;
  }

  if (!data) {
    return (
      <ErrorScreen
        errors={errors}
        onRetry={() => void handleRefresh()}
        retrying={refreshing}
      />
    );
  }

  const currentNav =
    NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="app-shell">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        status={data.status}
        hasQualityWarning={data.warnings.length > 0}
      />

      <main className="main-content">
        <header className="topbar">
          <div>
            <span className="eyebrow">{currentNav.eyebrow}</span>
            <h1>{currentNav.label}</h1>
          </div>

          <button
            type="button"
            className="refresh-btn"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? "spin" : ""} aria-hidden="true" />
            <span>{refreshing ? "Refreshing…" : "Refresh data"}</span>
          </button>
        </header>

        {isOffline && (
          <div className="warning-banner" role="status">
            <WifiOff size={16} aria-hidden="true" />
            <div className="warning-banner-body">
              <strong>Browser reports offline mode.</strong> Localhost API calls to{" "}
              <span className="mono">127.0.0.1:8000</span> continue to work when the
              local FastAPI server is running.
            </div>
          </div>
        )}

        <PartialWarningBanner
          warnings={data.warnings}
          onRetry={() => void handleRefresh()}
        />

        {errors.length > 0 && (
          <PartialWarningBanner
            warnings={errors}
            onRetry={() => void handleRefresh()}
          />
        )}

        <div className="view-frame" key={activeSection}>
          <ErrorBoundary>
            {activeSection === "overview" && (
              <OverviewView data={data} onNavigate={handleSelectSection} />
            )}
            {activeSection === "sensors" && <SensorsView data={data} />}
            {activeSection === "quality" && <QualityView />}
            {activeSection === "scenarios" && <ScenariosView data={data} />}
            {activeSection === "checkpoints" && <CheckpointsView data={data} />}
            {activeSection === "inventory" && <InventoryView data={data} />}
          </ErrorBoundary>
        </div>

        <footer className="app-footer">
          <span>THE BLACKOUT</span>
          <span className="footer-sep">·</span>
          <span>Synthetic benchmark inspection &amp; reporting</span>
          <span className="footer-sep">·</span>
          <span>Read-only local API data (no operational predictions)</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
