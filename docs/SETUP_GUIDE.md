# Setup Guide (Windows PowerShell)

All commands below target **Windows PowerShell 5.1** on `C:\Users\Lenovo\Desktop\THE-BLACKOUT`.

---

## Prerequisites

- **Python 3.11+** (existing venv is already present at `backend\venv`)
- **Node.js 20+** and **npm** (for the React + Vite frontend)
- No internet connection is required once dependencies are installed.

---

## 1. Backend Setup & Startup

### Activate or create virtual environment (only if setting up fresh)
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\backend

# Skip if backend\venv already exists
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### Start the FastAPI server
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify the backend in a second PowerShell window:
```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```
Expected response: `status: healthy`.

Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

---

## 2. Frontend Setup & Startup

```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend

# Only needed on a fresh machine or after package.json changes
npm install

# Start local dev server
npm run dev -- --host 127.0.0.1 --port 5173
```

Open **`http://127.0.0.1:5173`** in your browser.

### Optional: Custom Backend URL
By default, `frontend/src/api/client.ts` connects to `http://127.0.0.1:8000`. To override it without editing source files, create `frontend/.env.local`:
```powershell
Set-Content -Path "C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend\.env.local" -Value "VITE_API_BASE_URL=http://127.0.0.1:8000"
```

---

## 3. Running Automated Tests & Quality Checks

### Backend & Data Integrity Tests (`unittest`, zero extra packages)
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT
.\backend\venv\Scripts\python.exe -m unittest discover -s tests -v
```

### Frontend Lint, Typecheck & Production Build
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run lint
npm run build
```

### Preview the Production Build Locally
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\frontend
npm run preview -- --host 127.0.0.1 --port 4173
```
CORS in `backend/app/main.py` already allows both `5173` (dev) and `4173` (preview) on `localhost` and `127.0.0.1`.

### Re-Running the Wildfire Engine (Optional)
Precomputed outputs are already present inside `engine\outputs\`. To regenerate them from scratch (takes several minutes):
```powershell
cd C:\Users\Lenovo\Desktop\THE-BLACKOUT\engine
..\backend\venv\Scripts\python.exe run_pipeline.py
..\backend\venv\Scripts\python.exe run_containment.py
```

---

## 4. Data Safety Guidelines

- **Do not edit or overwrite files inside `data/raw/`.** Raw CSV immutability is verified by SHA-256 checksums in `tests/test_data_integrity.py`.
- The backend API is strictly read-only (`GET` routes only).
- Do not commit `backend/venv/`, `frontend/node_modules/`, or `frontend/dist/`.

---

## 5. Troubleshooting (Windows PowerShell)

| Issue | Resolution |
| --- | --- |
| `WinError 10048: only one usage of each socket address` on port `8000` | Another `uvicorn` instance is already running. Check with `Get-NetTCPConnection -LocalPort 8000` and stop the old PID with `Stop-Process -Id <PID>` if needed. |
| Frontend displays `"Cannot reach backend at http://127.0.0.1:8000"` | Ensure the backend PowerShell window is running and `http://127.0.0.1:8000/health` returns JSON. |
| `ModuleNotFoundError: No module named 'fastapi'` | Always invoke `.\venv\Scripts\python.exe` instead of the global `python` binary. |
| `PowerShell execution policy blocks Activate.ps1` | Skip activating and invoke `.\venv\Scripts\python.exe` directly (as shown above). |
| `TestClient` fails mentioning `httpx2` | `httpx2` is intentionally not required; use the built-in `unittest` suite in `tests/`. |
