"""Integration and reliability tests for the wildfire engine API endpoints."""

from __future__ import annotations

import base64
import json
import pickle
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = PROJECT_ROOT / "backend"
ENGINE_OUTPUTS = PROJECT_ROOT / "engine" / "outputs"

sys.path.insert(0, str(BACKEND_DIR))
from app.services import engine_service  # noqa: E402


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class EngineEndpointsTest(unittest.TestCase):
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
                with urllib.request.urlopen(f"{cls.base_url}/health", timeout=1) as r:
                    if r.status == 200:
                        return
            except Exception:
                time.sleep(0.15)
        cls.tearDownClass()
        raise RuntimeError("FastAPI engine test server failed to start.")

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

    def _get(self, path: str):
        with urllib.request.urlopen(f"{self.base_url}{path}", timeout=20) as r:
            return r.status, json.loads(r.read().decode("utf-8"))

    def test_forecast_matches_maps_pkl_and_hides_blind_truth(self) -> None:
        with open(ENGINE_OUTPUTS / "maps.pkl", "rb") as fh:
            maps_data = pickle.load(fh)

        status, fc = self._get("/api/engine/forecast?scenario=CAL01&cutoff=30&layer=affected")
        self.assertEqual(status, 200)
        self.assertTrue(fc["truth_available"])
        self.assertIsNotNone(fc["truth_b64"])
        arr = maps_data["maps"][("CAL01", 30)][1]
        self.assertAlmostEqual(fc["expected_cells"]["affected"], round(float(arr.sum()), 1), places=1)
        decoded = np.frombuffer(base64.b64decode(fc["grid_b64"]), dtype=np.uint8)
        self.assertEqual(decoded.size, 4096)

        status_b, fcb = self._get("/api/engine/forecast?scenario=BLIND02&cutoff=42&layer=new60")
        self.assertEqual(status_b, 200)
        self.assertFalse(fcb["truth_available"])
        self.assertIsNone(fcb["truth_b64"])

    def test_sensor_trust_matches_maps_pkl(self) -> None:
        with open(ENGINE_OUTPUTS / "maps.pkl", "rb") as fh:
            maps_data = pickle.load(fh)
        expected_last = maps_data["trust"][("BLIND01", 54)][-1]
        status, tr = self._get("/api/engine/trust?scenario=BLIND01&cutoff=54")
        self.assertEqual(status, 200)
        self.assertEqual(tr["latest"]["step"], int(expected_last[0]))
        self.assertAlmostEqual(tr["latest"]["DRONE_A"], round(float(expected_last[1]), 4), places=4)

    def test_containment_matches_runs_pkl_and_no_fake_time(self) -> None:
        with open(ENGINE_OUTPUTS / "runs.pkl", "rb") as fh:
            runs = pickle.load(fh)
        exp = runs[("CAL01", "optimised", 6)]

        status, ct = self._get("/api/engine/containment?scenario=CAL01&strategy=optimised&units=6")
        self.assertEqual(status, 200)
        self.assertEqual(len(ct["affected_b64"]), 55)
        self.assertAlmostEqual(ct["kpi"]["burned_ha"], round(float(exp["burned_ha"]), 2), places=2)
        self.assertIsNone(ct["kpi"]["containment_min"])
        self.assertEqual(len(ct["comparison"]), 3)

    def test_validation_matches_files_and_sanitizes_terrain_fuel(self) -> None:
        card = json.loads((ENGINE_OUTPUTS / "model_card.json").read_text(encoding="utf-8"))
        val_df = pd.read_csv(ENGINE_OUTPUTS / "validation_summary.csv")
        int_df = pd.read_csv(ENGINE_OUTPUTS / "intervention_comparison.csv")

        status, res = self._get("/api/engine/validation")
        self.assertEqual(status, 200)
        self.assertEqual(res["model_card"]["spread_scale"], card["spread_scale"])
        self.assertEqual(len(res["validation_summary"]), len(val_df))
        self.assertEqual(len(res["intervention_comparison"]), len(int_df))
        # -999 fuel_density values in processed terrain.csv must be masked and imputed
        self.assertEqual(res["terrain_safety"]["invalid_fuel_density_masked"], 70)
        self.assertGreaterEqual(res["terrain_safety"]["fuel_min"], 0.0)
        self.assertLessEqual(res["terrain_safety"]["fuel_max"], 1.0)

    def test_invalid_params_return_400(self) -> None:
        bad_urls = [
            "/api/engine/forecast?scenario=NOPE&cutoff=30&layer=affected",
            "/api/engine/forecast?scenario=CAL01&cutoff=25&layer=affected",
            "/api/engine/forecast?scenario=CAL01&cutoff=30&layer=invalid",
            "/api/engine/trust?scenario=CAL01&cutoff=99",
            "/api/engine/containment?scenario=CAL01&strategy=no_action&units=6",
            "/api/engine/containment?scenario=CAL01&strategy=optimised&units=0",
            "/api/engine/containment?scenario=CAL01&strategy=bad&units=4",
        ]
        for url in bad_urls:
            with self.subTest(url=url):
                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    self._get(url)
                self.assertEqual(ctx.exception.code, 400)

    def test_missing_output_error_names_producer_script(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(engine_service, "ENGINE_OUTPUTS", Path(tmp)):
                engine_service._load_maps_pkl.cache_clear()
                engine_service._load_runs_pkl.cache_clear()
                try:
                    with self.assertRaises(FileNotFoundError) as ctx_m:
                        engine_service.get_forecast("CAL01", 30, "affected")
                    self.assertIn("run_pipeline.py", str(ctx_m.exception))

                    with self.assertRaises(FileNotFoundError) as ctx_r:
                        engine_service.get_containment_run("CAL01", "optimised", 6)
                    self.assertIn("run_containment.py", str(ctx_r.exception))
                finally:
                    engine_service._load_maps_pkl.cache_clear()
                    engine_service._load_runs_pkl.cache_clear()

    def test_sanitized_terrain_has_zero_negative_fuel_values(self) -> None:
        engine_service.load_sanitized_terrain.cache_clear()
        terrain = engine_service.load_sanitized_terrain()
        fuel = np.frombuffer(base64.b64decode(terrain["fuel_b64"]), dtype=np.uint8)
        self.assertEqual(terrain["invalid_fuel_density_masked"], 70)
        self.assertGreater(int(fuel.min()), 0)
        self.assertGreaterEqual(terrain["fuel_min"], 0.0)


if __name__ == "__main__":
    unittest.main()
