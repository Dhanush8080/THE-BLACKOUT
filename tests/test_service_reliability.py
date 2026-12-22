"""Unit tests for config paths, missing-file handling, and invalid-file errors."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from app import config  # noqa: E402
from app.services import analytics_service, dataset_service  # noqa: E402


class ServiceReliabilityTest(unittest.TestCase):
    """Uses isolated temporary directories; never modifies real data/ or reports/."""

    def test_config_paths_exist(self) -> None:
        self.assertEqual(config.PROJECT_ROOT, PROJECT_ROOT)
        self.assertTrue(config.DATA_RAW.is_dir())
        self.assertTrue(config.DATA_PROCESSED.is_dir())
        self.assertTrue(config.REPORTS.is_dir())
        self.assertTrue(config.MANIFEST_PATH.is_file())

    def test_missing_manifest_raises_file_not_found(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "nonexistent_manifest.json"
            with mock.patch.object(dataset_service, "MANIFEST_PATH", missing):
                with self.assertRaises(FileNotFoundError):
                    dataset_service.load_manifest()

    def test_corrupt_manifest_json_raises_value_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad_json = Path(tmp) / "dataset_manifest.json"
            bad_json.write_text("{broken json", encoding="utf-8")
            with mock.patch.object(dataset_service, "MANIFEST_PATH", bad_json):
                with self.assertRaises(ValueError) as ctx:
                    dataset_service.load_manifest()
                self.assertIn("dataset_manifest.json", str(ctx.exception))

    def test_missing_optional_reports_return_none(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            empty_reports = Path(tmp)
            with mock.patch.object(dataset_service, "REPORTS", empty_reports):
                result = dataset_service.get_quality_reports()
                self.assertTrue(all(val is None for val in result.values()))

    def test_missing_csv_raises_file_not_found(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(dataset_service, "DATA_RAW", Path(tmp)):
                with self.assertRaises(FileNotFoundError):
                    dataset_service.get_sensor_sources()
                with self.assertRaises(FileNotFoundError):
                    dataset_service.get_checkpoints()

    def test_empty_csv_raises_value_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            empty_csv = Path(tmp) / "sensor_sources.csv"
            empty_csv.write_text("", encoding="utf-8")
            with mock.patch.object(dataset_service, "DATA_RAW", Path(tmp)):
                with self.assertRaises(ValueError) as ctx:
                    dataset_service.get_sensor_sources()
                self.assertIn("sensor_sources.csv", str(ctx.exception))

    def test_analytics_missing_and_empty_csv(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "missing.csv"
            with self.assertRaises(FileNotFoundError):
                analytics_service._read_csv_cached(str(missing))

            empty = Path(tmp) / "empty.csv"
            empty.write_text("", encoding="utf-8")
            with self.assertRaises(ValueError) as ctx:
                analytics_service._read_csv_cached(str(empty))
            self.assertIn("empty.csv", str(ctx.exception))

    def test_analytics_invalid_filters_raise_value_error(self) -> None:
        with self.assertRaises(ValueError):
            analytics_service.get_sensor_analytics(scenario_id="INVALID")
        with self.assertRaises(ValueError):
            analytics_service.get_sensor_analytics(source_id="INVALID")
        with self.assertRaises(ValueError):
            analytics_service.get_sensor_analytics(cutoff_step=123)
        with self.assertRaises(ValueError):
            analytics_service.get_availability_analytics(dataset="invalid")


if __name__ == "__main__":
    unittest.main()
