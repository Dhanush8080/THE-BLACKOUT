import type {
  AvailabilityAnalyticsResponse,
  CheckpointRecord,
  DashboardData,
  DatasetStatus,
  EndpointError,
  EngineContainmentResponse,
  EngineForecastResponse,
  EngineLayer,
  EngineStrategy,
  EngineTrustResponse,
  EngineValidationResponse,
  FileInventoryMap,
  QualityAnalyticsResponse,
  QualityReports,
  ScenariosMap,
  SensorAnalyticsResponse,
  SensorSource,
} from "../types/api";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL?.trim() || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const REQUEST_TIMEOUT_MS = 15000;

async function fetchEndpoint<T>(
  endpoint: string,
  externalSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      let detail = `HTTP ${response.status} ${response.statusText}`;
      try {
        const payload = (await response.json()) as { detail?: string };
        if (payload?.detail) {
          detail = `HTTP ${response.status}: ${payload.detail}`;
        }
      } catch {
        // Non-JSON error body
      }
      const err = new Error(detail) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new Error(`Invalid JSON returned by ${endpoint}.`);
    }
  } catch (err) {
    if (timedOut) {
      throw new Error(
        `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s connecting to ${API_BASE_URL}.`,
      );
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    if (err instanceof TypeError) {
      throw new Error(
        `Cannot reach backend at ${API_BASE_URL}. Check that FastAPI (uvicorn) is running.`,
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function toEndpointError(endpoint: string, reason: unknown): EndpointError {
  if (reason instanceof Error) {
    const withStatus = reason as Error & { status?: number };
    return {
      endpoint,
      message: reason.message || "Request failed",
      status: withStatus.status,
    };
  }
  return { endpoint, message: "Unexpected network error" };
}

export async function loadDashboardData(
  signal?: AbortSignal,
): Promise<{ data: DashboardData | null; errors: EndpointError[] }> {
  const [statusRes, scenariosRes, sensorsRes, checkpointsRes, filesRes, qualityRes] =
    await Promise.allSettled([
      fetchEndpoint<DatasetStatus>("/api/status", signal),
      fetchEndpoint<ScenariosMap>("/api/scenarios", signal),
      fetchEndpoint<SensorSource[]>("/api/sensors", signal),
      fetchEndpoint<CheckpointRecord[]>("/api/checkpoints", signal),
      fetchEndpoint<FileInventoryMap>("/api/files", signal),
      fetchEndpoint<QualityReports>("/api/quality", signal),
    ]);

  if (signal?.aborted) {
    throw new DOMException("Aborted", "AbortError");
  }

  const coreResults = [
    ["/api/status", statusRes],
    ["/api/scenarios", scenariosRes],
    ["/api/sensors", sensorsRes],
    ["/api/checkpoints", checkpointsRes],
    ["/api/files", filesRes],
  ] as const;

  const coreErrors: EndpointError[] = [];
  for (const [endpoint, result] of coreResults) {
    if (result.status === "rejected") {
      coreErrors.push(toEndpointError(endpoint, result.reason));
    }
  }

  if (coreErrors.length > 0) {
    const allErrors = [...coreErrors];
    if (qualityRes.status === "rejected") {
      allErrors.push(toEndpointError("/api/quality", qualityRes.reason));
    }
    return { data: null, errors: allErrors };
  }

  const warnings: EndpointError[] = [];
  if (qualityRes.status === "rejected") {
    warnings.push(toEndpointError("/api/quality", qualityRes.reason));
  }

  return {
    data: {
      status: (statusRes as PromiseFulfilledResult<DatasetStatus>).value,
      scenarios: (scenariosRes as PromiseFulfilledResult<ScenariosMap>).value,
      sensors: (sensorsRes as PromiseFulfilledResult<SensorSource[]>).value,
      checkpoints: (checkpointsRes as PromiseFulfilledResult<CheckpointRecord[]>).value,
      files: (filesRes as PromiseFulfilledResult<FileInventoryMap>).value,
      quality:
        qualityRes.status === "fulfilled"
          ? qualityRes.value
          : null,
      warnings,
      fetchedAt: new Date(),
    },
    errors: [],
  };
}

function buildQuery(params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export function fetchSensorAnalytics(
  filters: {
    scenario_id?: string | null;
    source_id?: string | null;
    cutoff_step?: number | null;
  },
  signal?: AbortSignal,
): Promise<SensorAnalyticsResponse> {
  const qs = buildQuery({
    scenario_id: filters.scenario_id,
    source_id: filters.source_id,
    cutoff_step: filters.cutoff_step,
  });
  return fetchEndpoint<SensorAnalyticsResponse>(`/api/analytics/sensors${qs}`, signal);
}

export function fetchQualityAnalytics(
  signal?: AbortSignal,
): Promise<QualityAnalyticsResponse> {
  return fetchEndpoint<QualityAnalyticsResponse>("/api/analytics/quality", signal);
}

export function fetchAvailabilityAnalytics(
  filters: {
    dataset: "thermal" | "weather";
    scenario_id?: string | null;
    source_id?: string | null;
    cutoff_step?: number | null;
  },
  signal?: AbortSignal,
): Promise<AvailabilityAnalyticsResponse> {
  const qs = buildQuery({
    dataset: filters.dataset,
    scenario_id: filters.scenario_id,
    source_id: filters.dataset === "thermal" ? filters.source_id : null,
    cutoff_step: filters.cutoff_step,
  });
  return fetchEndpoint<AvailabilityAnalyticsResponse>(
    `/api/analytics/availability${qs}`,
    signal,
  );
}

export function fetchEngineForecast(
  scenario: string,
  cutoff: number,
  layer: EngineLayer,
  signal?: AbortSignal,
): Promise<EngineForecastResponse> {
  const qs = buildQuery({ scenario, cutoff, layer });
  return fetchEndpoint<EngineForecastResponse>(`/api/engine/forecast${qs}`, signal);
}

export function fetchEngineTrust(
  scenario: string,
  cutoff: number,
  signal?: AbortSignal,
): Promise<EngineTrustResponse> {
  const qs = buildQuery({ scenario, cutoff });
  return fetchEndpoint<EngineTrustResponse>(`/api/engine/trust${qs}`, signal);
}

export function fetchEngineContainment(
  scenario: string,
  strategy: EngineStrategy,
  units: number,
  signal?: AbortSignal,
): Promise<EngineContainmentResponse> {
  const qs = buildQuery({ scenario, strategy, units });
  return fetchEndpoint<EngineContainmentResponse>(`/api/engine/containment${qs}`, signal);
}

export function fetchEngineValidation(
  signal?: AbortSignal,
): Promise<EngineValidationResponse> {
  return fetchEndpoint<EngineValidationResponse>("/api/engine/validation", signal);
}
