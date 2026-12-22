from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]

DATA_RAW = PROJECT_ROOT / "data" / "raw"
DATA_PROCESSED = PROJECT_ROOT / "data" / "processed"
REPORTS = PROJECT_ROOT / "reports"

MANIFEST_PATH = REPORTS / "dataset_manifest.json"

PROJECT_NAME = "THE BLACKOUT"
API_VERSION = "1.0.0"