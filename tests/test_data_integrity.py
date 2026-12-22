"""Data integrity tests verifying raw checksums, checkpoints, and manifest accuracy."""

from __future__ import annotations

import hashlib
import json
import unittest
from pathlib import Path

import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_RAW = PROJECT_ROOT / "data" / "raw"
DATA_PROCESSED = PROJECT_ROOT / "data" / "processed"
REPORTS = PROJECT_ROOT / "reports"

# Baseline SHA-256 checksums captured prior to Stage 5 editing (2026-12-22)
RAW_BASELINE_SHA256 = {
    "data/raw/calibration_truth.csv": "714E413E4E30CCAD68E75DFAD3582C51ED493F14183B1FC38169B50D390A41FA",
    "data/raw/checkpoints.csv": "822E009F9234B89CEC03F8D5C046615C6830458CF98E1792B0CFB9CE3937DB77",
    "data/raw/core_reference/historical_transitions.csv": "6D9E1701BD7A789B891DC5E61C5715A72F71D27877876AE40F7BFFCE459E3744",
    "data/raw/core_reference/resources.csv": "97C6B4686413EA65EED007C21B7BF5C688BA43D4C2E9709F4E134B7FAB1E3D7B",
    "data/raw/core_reference/terrain.csv": "8429997840AC8EF97A2FE3C2A8E53D4553E62D5B45076F6BB939E1F9296E73CA",
    "data/raw/core_reference/weather.csv": "0754C27A5D2428B8646AE12B848071268E60338EB886F53A8AE46DABF18233AB",
    "data/raw/scenario_catalog.csv": "540100748F91166CC35E2CC0B4A731C93C2EC1F11D9A56A948F528502FC9F166",
    "data/raw/sensor_sources.csv": "89C02ED44E4312FCCF2F9D032E92047094D2F8CAA26D962314A6F44CBB246975",
    "data/raw/thermal_packets.csv": "1AB771D23B1EB62FD5D2DA2C8622960797A455D2CF562829A221EDBD40BF8071",
    "data/raw/weather_packets.csv": "038E5EA616394E53B2EE4A2889AA9B0B0474C5372277E16FE5E4CB5815347464",
}

MANIFEST_PATHS = {
    "thermal_packets": DATA_RAW / "thermal_packets.csv",
    "weather_packets": DATA_RAW / "weather_packets.csv",
    "calibration_truth": DATA_RAW / "calibration_truth.csv",
    "checkpoints": DATA_RAW / "checkpoints.csv",
    "scenario_catalog": DATA_RAW / "scenario_catalog.csv",
    "sensor_sources": DATA_RAW / "sensor_sources.csv",
    "terrain_cleaned": DATA_PROCESSED / "core_reference" / "terrain.csv",
    "weather_reference_cleaned": DATA_PROCESSED / "core_reference" / "weather.csv",
    "historical_transitions_cleaned": DATA_PROCESSED / "core_reference" / "historical_transitions.csv",
    "resources": DATA_RAW / "core_reference" / "resources.csv",
}


class DataIntegrityTest(unittest.TestCase):
    """Confirms raw CSV immutability, manifest accuracy, and processed checkpoint validity."""

    def test_raw_csv_checksums_unchanged(self) -> None:
        for rel_path, expected_hash in RAW_BASELINE_SHA256.items():
            full_path = PROJECT_ROOT / rel_path
            self.assertTrue(full_path.is_file(), f"Missing raw CSV: {rel_path}")
            digest = hashlib.sha256(full_path.read_bytes()).hexdigest().upper()
            self.assertEqual(digest, expected_hash, f"Raw CSV hash changed: {rel_path}")

    def test_manifest_counts_match_actual_csvs(self) -> None:
        manifest = json.loads((REPORTS / "dataset_manifest.json").read_text(encoding="utf-8"))
        for key, path in MANIFEST_PATHS.items():
            with self.subTest(dataset=key):
                self.assertTrue(path.is_file(), f"Missing file for manifest key {key}")
                df = pd.read_csv(path)
                entry = manifest["files"][key]
                self.assertEqual(entry["rows"], len(df))
                self.assertEqual(entry["columns"], list(df.columns))
                expected_missing = {
                    str(col): int(cnt) for col, cnt in df.isna().sum().items() if int(cnt) > 0
                }
                self.assertEqual(entry["missing_values"], expected_missing)

    def test_all_30_processed_checkpoints_valid_and_deduplicated(self) -> None:
        validation = json.loads((REPORTS / "checkpoint_validation.json").read_text(encoding="utf-8"))
        self.assertEqual(validation["files_checked"], 30)
        self.assertEqual(validation["passed"], 30)
        self.assertEqual(validation["failed"], 0)

        for scen in ["CAL01", "BLIND01", "BLIND02"]:
            for step in [18, 30, 42, 54, 66]:
                for dtype in ["thermal", "weather"]:
                    csv_path = (
                        DATA_PROCESSED / "checkpoints" / scen / f"{scen}_step_{step:03d}_{dtype}.csv"
                    )
                    with self.subTest(file=csv_path.name):
                        self.assertTrue(csv_path.is_file())
                        df = pd.read_csv(csv_path)
                        self.assertEqual(int(df.duplicated().sum()), 0)
                        self.assertEqual(int(df["packet_id"].duplicated().sum()), 0)
                        self.assertTrue((df["scenario_id"] == scen).all())
                        self.assertTrue((df["available_step"] <= step).all())
                        self.assertTrue((df["event_step"] <= step).all())

    def test_core_reference_cleaned_deduplicated(self) -> None:
        for name in ["terrain.csv", "weather.csv", "historical_transitions.csv"]:
            df = pd.read_csv(DATA_PROCESSED / "core_reference" / name)
            self.assertEqual(int(df.duplicated().sum()), 0, f"Duplicates remain in {name}")


if __name__ == "__main__":
    unittest.main()
