"""Comprehensive automated tests for Stage 7 Offline Benchmark Evaluation Framework.

Uses isolated temporary directories for all prediction inputs and evaluation reports.
Never modifies data/raw/, data/predictions/, or reports/evaluation/.
"""

from __future__ import annotations

import json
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

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = PROJECT_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.services import evaluation_service  # noqa: E402


def _write_csv(path: Path, rows: list[dict], columns: list[str] | None = None) -> Path:
    df = pd.DataFrame(rows, columns=columns) if columns else pd.DataFrame(rows)
    df.to_csv(path, index=False)
    return path


def _sample_rows(
    scenario_id: str = "CAL01",
    cutoff_step: int = 18,
    target: str = "burning_now",
    horizon_steps: int = 0,
    cells: list[str] | None = None,
    pred_value: float = 0.25,
) -> list[dict]:
    chosen = cells if cells is not None else ["C0000", "C0001", "C0002", "C0003"]
    return [
        {
            "scenario_id": scenario_id,
            "cutoff_step": cutoff_step,
            "cell_id": cid,
            "target": target,
            "horizon_steps": horizon_steps,
            "predicted_value": pred_value,
        }
        for cid in chosen
    ]


class EvaluationServiceTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_dir = Path(self._tmp.name)
        self.preds_dir = self.tmp_dir / "predictions"
        self.reports_dir = self.tmp_dir / "reports"
        self.preds_dir.mkdir()
        self.reports_dir.mkdir()
        self._p1 = mock.patch.object(evaluation_service, "DATA_PREDICTIONS", self.preds_dir)
        self._p2 = mock.patch.object(evaluation_service, "EVALUATION_REPORTS", self.reports_dir)
        self._p1.start()
        self._p2.start()

    def tearDown(self) -> None:
        self._p1.stop()
        self._p2.stop()
        self._tmp.cleanup()

    def test_valid_prediction_and_cal01_metrics_and_report_saved(self) -> None:
        truth = pd.read_csv(PROJECT_ROOT / "data" / "raw" / "calibration_truth.csv")
        sub = truth[(truth["cutoff_step"] == 18)].head(20)
        rows = [
            {
                "scenario_id": "CAL01",
                "cutoff_step": 18,
                "cell_id": str(r["cell_id"]),
                "target": "burning_now",
                "horizon_steps": 0,
                "predicted_value": 0.9 if int(r["burning_now"]) == 1 else 0.1,
            }
            for _, r in sub.iterrows()
        ]
        _write_csv(self.preds_dir / "valid_cal.csv", rows)

        val = evaluation_service.validate_prediction_file("valid_cal.csv")
        self.assertEqual(val["validation_status"], "passed_with_missing")
        self.assertTrue(val["valid_for_evaluation"])
        self.assertEqual(val["missing_records"], 4096 - 20)

        report = evaluation_service.run_evaluation("valid_cal.csv", scenario_id="CAL01", cutoff_step=18, target="burning_now")
        self.assertEqual(report["evaluation_mode"], "calibration_evaluation")
        self.assertEqual(report["valid_matched_records"], 20)
        self.assertEqual(report["missing_records"], 4096 - 20)
        self.assertAlmostEqual(report["metrics"]["brier_score"], 0.01, places=5)
        self.assertAlmostEqual(report["metrics"]["accuracy"], 1.0, places=5)
        self.assertIn("confusion_matrix", report["metrics"])

        # Persisted report can be listed and fetched
        listed = evaluation_service.list_evaluation_reports()
        self.assertEqual(len(listed), 1)
        fetched = evaluation_service.get_evaluation_report(report["report_id"])
        self.assertEqual(fetched["report_id"], report["report_id"])

    def test_missing_columns_rejected(self) -> None:
        _write_csv(
            self.preds_dir / "missing_col.csv",
            [{"scenario_id": "CAL01", "cutoff_step": 18, "cell_id": "C0000"}],
        )
        val = evaluation_service.validate_prediction_file("missing_col.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertIn("predicted_value", val["missing_columns"])
        with self.assertRaises(ValueError):
            evaluation_service.run_evaluation("missing_col.csv")

    def test_invalid_scenario_rejected(self) -> None:
        _write_csv(self.preds_dir / "bad_scn.csv", _sample_rows(scenario_id="FAKE01"))
        val = evaluation_service.validate_prediction_file("bad_scn.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertGreater(val["invalid_records"], 0)
        with self.assertRaises(ValueError):
            evaluation_service.run_evaluation("bad_scn.csv")

    def test_invalid_checkpoint_rejected(self) -> None:
        _write_csv(self.preds_dir / "bad_step.csv", _sample_rows(cutoff_step=25))
        val = evaluation_service.validate_prediction_file("bad_step.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertGreater(val["invalid_records"], 0)

    def test_invalid_cell_id_rejected(self) -> None:
        _write_csv(self.preds_dir / "bad_cell.csv", _sample_rows(cells=["C9999", "BAD"]))
        val = evaluation_service.validate_prediction_file("bad_cell.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertEqual(val["invalid_records"], 2)

    def test_invalid_probability_values_rejected(self) -> None:
        rows = [
            {"scenario_id": "CAL01", "cutoff_step": 18, "cell_id": "C0000", "target": "burning_now", "horizon_steps": 0, "predicted_value": -0.1},
            {"scenario_id": "CAL01", "cutoff_step": 18, "cell_id": "C0001", "target": "burning_now", "horizon_steps": 0, "predicted_value": 1.2},
            {"scenario_id": "CAL01", "cutoff_step": 18, "cell_id": "C0002", "target": "burning_now", "horizon_steps": 0, "predicted_value": "not_a_num"},
            {"scenario_id": "CAL01", "cutoff_step": 18, "cell_id": "C0003", "target": "burning_now", "horizon_steps": 0, "predicted_value": -999},
        ]
        _write_csv(self.preds_dir / "bad_prob.csv", rows)
        val = evaluation_service.validate_prediction_file("bad_prob.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertEqual(val["invalid_records"], 4)

    def test_duplicate_keys_rejected(self) -> None:
        rows = _sample_rows(cells=["C0000", "C0000", "C0001"])
        _write_csv(self.preds_dir / "dup.csv", rows)
        val = evaluation_service.validate_prediction_file("dup.csv")
        self.assertEqual(val["validation_status"], "failed")
        self.assertEqual(val["duplicate_keys"], 1)

    def test_invalid_target_horizon_rejected(self) -> None:
        _write_csv(
            self.preds_dir / "bad_hrz.csv",
            _sample_rows(target="new_affected_3", horizon_steps=6),
        )
        val = evaluation_service.validate_prediction_file("bad_hrz.csv")
        self.assertEqual(val["validation_status"], "failed")

    def test_blind_scenario_disables_truth_metrics(self) -> None:
        _write_csv(
            self.preds_dir / "blind01.csv",
            _sample_rows(scenario_id="BLIND01", cutoff_step=18, target="affected_now", horizon_steps=0, pred_value=0.4),
        )
        report = evaluation_service.run_evaluation(
            "blind01.csv", scenario_id="BLIND01", cutoff_step=18, target="affected_now"
        )
        self.assertEqual(report["evaluation_mode"], "structural_validation_only")
        self.assertIsNone(report["metrics"])
        self.assertEqual(report["valid_matched_records"], 0)
        self.assertEqual(report["valid_structural_records"], 4)
        self.assertEqual(report["missing_records"], 4092)

    def test_empty_evaluation_group(self) -> None:
        _write_csv(self.preds_dir / "cal18.csv", _sample_rows(scenario_id="CAL01", cutoff_step=18))
        report = evaluation_service.run_evaluation(
            "cal18.csv", scenario_id="CAL01", cutoff_step=30, target="burning_now"
        )
        self.assertEqual(report["validation_status"], "empty_group")
        self.assertEqual(report["evaluation_mode"], "empty_group")
        self.assertIsNone(report["metrics"])
        self.assertEqual(report["valid_matched_records"], 0)

    def test_corrupt_and_empty_input_files(self) -> None:
        empty = self.preds_dir / "empty.csv"
        empty.write_text("", encoding="utf-8")
        with self.assertRaises(ValueError):
            evaluation_service.validate_prediction_file("empty.csv")

        headers_only = self.preds_dir / "headers_only.csv"
        headers_only.write_text(
            "scenario_id,cutoff_step,cell_id,target,horizon_steps,predicted_value\n",
            encoding="utf-8",
        )
        val = evaluation_service.validate_prediction_file("headers_only.csv")
        self.assertEqual(val["validation_status"], "failed")

    def test_path_traversal_rejected(self) -> None:
        with self.assertRaises(ValueError):
            evaluation_service.validate_prediction_file("../raw/thermal_packets.csv")
        with self.assertRaises(ValueError):
            evaluation_service.get_evaluation_report("../dataset_manifest")


class EvaluationApiTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            cls.port = int(s.getsockname()[1])
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.proc = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(cls.port)],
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
        raise RuntimeError("Evaluation API test server failed to start.")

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

    def test_get_endpoints_and_error_handling(self) -> None:
        with urllib.request.urlopen(f"{self.base_url}/api/evaluation/status", timeout=10) as r:
            self.assertEqual(r.status, 200)
            st = json.loads(r.read().decode("utf-8"))
            self.assertTrue(st["no_model_included"])
            self.assertEqual(st["calibration_scenario"], "CAL01")

        with urllib.request.urlopen(f"{self.base_url}/api/evaluation/inputs", timeout=10) as r:
            self.assertEqual(r.status, 200)
            inp = json.loads(r.read().decode("utf-8"))
            self.assertIn("files", inp)

        with urllib.request.urlopen(f"{self.base_url}/api/evaluation/reports", timeout=10) as r:
            self.assertEqual(r.status, 200)
            reps = json.loads(r.read().decode("utf-8"))
            self.assertIsInstance(reps, list)

        # Missing report returns 404
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(f"{self.base_url}/api/evaluation/reports/eval_missing_123", timeout=10)
        self.assertEqual(ctx.exception.code, 404)

        # POST missing file returns 404
        req = urllib.request.Request(
            f"{self.base_url}/api/evaluation/validate",
            data=json.dumps({"filename": "nonexistent.csv"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx_p:
            urllib.request.urlopen(req, timeout=10)
        self.assertEqual(ctx_p.exception.code, 404)

        # POST path traversal returns 400
        req_bad = urllib.request.Request(
            f"{self.base_url}/api/evaluation/run",
            data=json.dumps({"filename": "../raw/calibration_truth.csv"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx_b:
            urllib.request.urlopen(req_bad, timeout=10)
        self.assertEqual(ctx_b.exception.code, 400)


if __name__ == "__main__":
    unittest.main()
