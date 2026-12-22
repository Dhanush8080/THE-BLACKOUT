"""Integration tests for all THE BLACKOUT FastAPI HTTP endpoints."""

from __future__ import annotations

import json
import socket
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = PROJECT_ROOT / "backend"
DATA_RAW = PROJECT_ROOT / "data" / "raw"
DATA_PROCESSED = PROJECT_ROOT / "data" / "processed"
REPORTS = PROJECT_ROOT / "reports"


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class ApiEndpointsTest(unittest.TestCase):
    """Starts uvicorn on an ephemeral port and verifies every route against actual data."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                str(cls.port),
            ],
            cwd=str(BACKEND_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )

        deadline = time.time() + 15
        while time.time() < deadline:
            try:
                with urllib.request.urlopen(f"{cls.base_url}/health", timeout=1) as resp:
                    if resp.status == 200:
                        return
            except Exception:
                time.sleep(0.15)
        cls.tearDownClass()
        raise RuntimeError("FastAPI test server failed to start within 15 seconds.")

    @classmethod
    def tearDownClass(cls) -> None:
        if hasattr(cls, "proc"):
            if cls.proc.poll() is None:
                cls.proc.terminate()
                try:
                    cls.proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    cls.proc.kill()
            if cls.proc.stdout:
                cls.proc.stdout.close()
            if cls.proc.stderr:
                cls.proc.stderr.close()

    def _get_json(self, path: str, origin: str = "http://localhost:5173"):
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            headers={"Origin": origin, "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw_text = resp.read().decode("utf-8")
            # Reject NaN/Infinity literals in strict JSON parsing
            payload = json.loads(
                raw_text,
                parse_constant=lambda c: (_ for _ in ()).throw(
                    AssertionError(f"Non-standard JSON constant {c} returned by {path}")
                ),
            )
            return resp.status, dict(resp.headers), payload

    def test_root_and_health(self) -> None:
        status, headers, root = self._get_json("/")
        self.assertEqual(status, 200)
        self.assertEqual(root["project"], "THE BLACKOUT")
        self.assertEqual(headers.get("access-control-allow-origin"), "http://localhost:5173")

        status, _, health = self._get_json("/health")
        self.assertEqual(status, 200)
        self.assertEqual(health["status"], "healthy")
        self.assertIn("version", health)

    def test_status_matches_manifest(self) -> None:
        manifest = json.loads((REPORTS / "dataset_manifest.json").read_text(encoding="utf-8"))
        status, _, data = self._get_json("/api/status")
        self.assertEqual(status, 200)
        self.assertEqual(data["status"], "ready")
        self.assertEqual(data["files_found"], len(manifest["files"]))
        self.assertEqual(data["files_expected"], len(manifest["files"]))
        self.assertEqual(data["grid"], manifest["grid"])
        self.assertEqual(data["simulation"], manifest["simulation"])

    def test_scenarios_and_files_match_manifest(self) -> None:
        manifest = json.loads((REPORTS / "dataset_manifest.json").read_text(encoding="utf-8"))
        status_s, _, scenarios = self._get_json("/api/scenarios")
        self.assertEqual(status_s, 200)
        self.assertEqual(scenarios, manifest["scenarios"])

        status_f, _, files = self._get_json("/api/files")
        self.assertEqual(status_f, 200)
        self.assertEqual(set(files.keys()), set(manifest["files"].keys()))
        for key, entry in files.items():
            self.assertTrue(entry["exists"], f"Expected manifest entry {key} to exist")

    def test_sensors_and_checkpoints_match_csvs(self) -> None:
        sensors_df = pd.read_csv(DATA_RAW / "sensor_sources.csv").fillna("")
        status_s, _, sensors = self._get_json("/api/sensors")
        self.assertEqual(status_s, 200)
        self.assertEqual(len(sensors), len(sensors_df))
        self.assertEqual(
            [s["source_id"] for s in sensors],
            sensors_df["source_id"].tolist(),
        )

        cp_df = pd.read_csv(DATA_RAW / "checkpoints.csv")
        status_c, _, checkpoints = self._get_json("/api/checkpoints")
        self.assertEqual(status_c, 200)
        self.assertEqual(len(checkpoints), len(cp_df))

    def test_quality_reports_endpoint_exposes_all_keys(self) -> None:
        status, _, quality = self._get_json("/api/quality")
        self.assertEqual(status, 200)
        expected_keys = {
            "dataset_inspection",
            "checkpoint_validation",
            "checkpoint_engine",
            "checkpoint_integrity",
            "checkpoint_cleaning",
            "reference_validation",
            "reference_audit",
            "calibration_inspection",
            "scenario_metadata",
            "reference_cleaning",
            "sensor_quality",
        }
        self.assertTrue(expected_keys.issubset(quality.keys()))
        self.assertEqual(quality["checkpoint_integrity"]["passed"], 30)
        self.assertEqual(quality["checkpoint_integrity"]["failed"], 0)
        self.assertEqual(quality["sensor_quality"]["weather_summary"]["station_count"], 64)

    def test_analytics_sensors_raw_and_filtered(self) -> None:
        raw_t = pd.read_csv(DATA_RAW / "thermal_packets.csv")
        cal18_t = pd.read_csv(
            DATA_PROCESSED / "checkpoints" / "CAL01" / "CAL01_step_018_thermal.csv"
        )

        status, _, data_raw = self._get_json("/api/analytics/sensors")
        self.assertEqual(status, 200)
        self.assertEqual(data_raw["dataset_scope"], "raw")
        self.assertEqual(data_raw["total_thermal_packets"], len(raw_t))
        self.assertEqual(data_raw["total_unique_cells_observed"], int(raw_t["cell_id"].nunique()))

        for item in data_raw["sources"]:
            sub = raw_t[raw_t["source_id"] == item["source_id"]]
            self.assertEqual(item["total_packets"], len(sub))
            self.assertEqual(item["missing_thermal_values"], int(sub["thermal_value"].isna().sum()))
            self.assertEqual(item["sentinel_minus_999"], int((sub["thermal_value"] == -999).sum()))

        status, _, data_filt = self._get_json(
            "/api/analytics/sensors?scenario_id=CAL01&source_id=DRONE_A&cutoff_step=18"
        )
        self.assertEqual(status, 200)
        self.assertEqual(data_filt["dataset_scope"], "cleaned_checkpoint")
        self.assertEqual(len(data_filt["sources"]), 1)
        expected_drone_a = int((cal18_t["source_id"] == "DRONE_A").sum())
        self.assertEqual(data_filt["sources"][0]["total_packets"], expected_drone_a)

    def test_analytics_quality_counts(self) -> None:
        status, _, data = self._get_json("/api/analytics/quality")
        self.assertEqual(status, 200)
        self.assertEqual(data["summary"]["validation_passed"], 63)
        self.assertEqual(data["summary"]["validation_failed"], 0)
        self.assertEqual(data["summary"]["checkpoints_duplicates_removed"], 4267)
        self.assertEqual(data["summary"]["reference_duplicates_removed"], 245)
        self.assertEqual(len(data["datasets"]), 6)
        self.assertEqual(len(data["validation_suites"]), 3)

    def test_analytics_availability_enforces_cutoff(self) -> None:
        cal18_w = pd.read_csv(
            DATA_PROCESSED / "checkpoints" / "CAL01" / "CAL01_step_018_weather.csv"
        )
        raw_w = pd.read_csv(DATA_RAW / "weather_packets.csv")
        raw_cal_w = raw_w[raw_w["scenario_id"] == "CAL01"]

        status, _, data = self._get_json(
            "/api/analytics/availability?dataset=weather&scenario_id=CAL01&cutoff_step=18"
        )
        self.assertEqual(status, 200)
        self.assertEqual(data["dataset_scope"], "cleaned_checkpoint")
        self.assertEqual(data["total_packets"], len(cal18_w))
        self.assertLessEqual(data["max_available_step"], 18)
        self.assertLessEqual(max(p["step"] for p in data["available_step_counts"]), 18)
        expected_delayed = int(
            ((raw_cal_w["event_step"] <= 18) & (raw_cal_w["available_step"] > 18)).sum()
        )
        self.assertEqual(data["delayed_packets_excluded"], expected_delayed)

    def test_invalid_filter_params_return_400(self) -> None:
        bad_paths = [
            "/api/analytics/sensors?scenario_id=UNKNOWN",
            "/api/analytics/sensors?source_id=UNKNOWN",
            "/api/analytics/sensors?cutoff_step=999",
            "/api/analytics/availability?dataset=invalid",
        ]
        for path in bad_paths:
            with self.subTest(path=path):
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    self._get_json(path)
                self.assertEqual(ctx.exception.code, 400)

    def test_unknown_route_returns_404(self) -> None:
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self._get_json("/api/does-not-exist")
        self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main()
