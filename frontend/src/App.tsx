import { useCallback, useEffect, useState } from "react";
import { Presentation, RefreshCw, WifiOff } from "lucide-react";
import { loadDashboardData } from "./api/client";
import { DemoBar } from "./components/DemoBar";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Sidebar } from "./components/Sidebar";
import { DEMO_STEPS } from "./demo/demoSteps";
import { NAV_ITEMS } from "./navigation";
import {
  ErrorScreen,
  LoadingShell,
  PartialWarningBanner,
} from "./components/StateViews";
import type { DashboardData, EndpointError, SectionId } from "./types/api";
import { CheckpointsView } from "./views/CheckpointsView";
import { ContainmentView } from "./views/ContainmentView";
import { EvaluationView } from "./views/EvaluationView";
import { FireForecastView } from "./views/FireForecastView";
import { InventoryView } from "./views/InventoryView";
import { OverviewView } from "./views/OverviewView";
import { QualityView } from "./views/QualityView";
import { ScenariosView, type FocusFilter } from "./views/ScenariosView";
import { SensorsView } from "./views/SensorsView";
import "./App.css";

const VALID_SECTIONS = new Set<SectionId>([
  "overview",
  "forecast",
  "containment",
  "evaluation",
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
  const [demoActive, setDemoActive] = useState(false);
  const [demoStepIndex, setDemoStepIndex] = useState(0);
  const [focusFilter, setFocusFilter] = useState<FocusFilter | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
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

  const handleSelectSection = useCallback(
    (section: SectionId, filter?: FocusFilter) => {
      setActiveSection(section);
      setFocusFilter(filter ?? null);
      if (filter) {
        setFocusNonce((n) => n + 1);
      }
      const targetHash = `#${section}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = section;
      }
      if (demoActive) {
        const matchIdx = DEMO_STEPS.findIndex((s) => s.section === section);
        if (matchIdx >= 0) {
          setDemoStepIndex(matchIdx);
        }
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [demoActive],
  );

  const handleStartDemo = useCallback(() => {
    setDemoActive(true);
    setDemoStepIndex(0);
    const firstSection = DEMO_STEPS[0].section;
    setActiveSection(firstSection);
    if (window.location.hash !== `#${firstSection}`) {
      window.location.hash = firstSection;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleDemoStepChange = useCallback((nextIndex: number) => {
    const bounded = Math.max(0, Math.min(DEMO_STEPS.length - 1, nextIndex));
    setDemoStepIndex(bounded);
    const targetSection = DEMO_STEPS[bounded].section;
    setActiveSection(targetSection);
    if (window.location.hash !== `#${targetSection}`) {
      window.location.hash = targetSection;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleExitDemo = useCallback(() => {
    setDemoActive(false);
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

          <div className="topbar-actions">
            <button
              type="button"
              className={`demo-toggle-btn ${demoActive ? "active" : ""}`}
              onClick={() => (demoActive ? handleExitDemo() : handleStartDemo())}
            >
              <Presentation size={15} aria-hidden="true" />
              <span>{demoActive ? "Demo active" : "Demo mode"}</span>
            </button>

            <button
              type="button"
              className="refresh-btn"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw
                size={15}
                className={refreshing ? "spin" : ""}
                aria-hidden="true"
              />
              <span>{refreshing ? "Refreshing…" : "Refresh data"}</span>
            </button>
          </div>
        </header>

        {demoActive && (
          <DemoBar
            stepIndex={demoStepIndex}
            onStepChange={handleDemoStepChange}
            onExit={handleExitDemo}
          />
        )}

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
              <OverviewView
                data={data}
                onNavigate={handleSelectSection}
                onStartDemo={handleStartDemo}
                demoActive={demoActive}
              />
            )}
            {activeSection === "forecast" && <FireForecastView />}
            {activeSection === "containment" && <ContainmentView />}
            {activeSection === "evaluation" && <EvaluationView />}
            {activeSection === "sensors" && (
              <SensorsView
                key={`sensors-${focusNonce}`}
                data={data}
                initialScenario={focusFilter?.scenarioId ?? ""}
                initialCutoff={focusFilter?.cutoffStep ?? null}
              />
            )}
            {activeSection === "quality" && <QualityView />}
            {activeSection === "scenarios" && (
              <ScenariosView data={data} onNavigate={handleSelectSection} />
            )}
            {activeSection === "checkpoints" && (
              <CheckpointsView
                key={`checkpoints-${focusNonce}`}
                data={data}
                initialScenario={focusFilter?.scenarioId ?? "ALL"}
                initialCutoff={focusFilter?.cutoffStep ?? null}
              />
            )}
            {activeSection === "inventory" && <InventoryView data={data} />}
          </ErrorBoundary>
        </div>

        <footer className="app-footer">
          <span>THE BLACKOUT</span>
          <span className="footer-sep">·</span>
          <span>Offline wildfire intelligence &amp; benchmark console</span>
          <span className="footer-sep">·</span>
          <span>Synthetic simulator results only (not operational advice)</span>
        </footer>
      </main>
    </div>
  );
}

export default App;
