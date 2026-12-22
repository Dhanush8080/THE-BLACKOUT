"""Cleaning and integration. Cell id Cnnnn -> index = row*64 + col (row = y/100, col = x/100)."""
from pathlib import Path
import numpy as np, pandas as pd

N, CELL_M, STEP_MIN = 64, 100.0, 10
DATA = Path(__file__).resolve().parents[1] / "data"
SOURCES = ["DRONE_A", "DRONE_B", "SAT_A", "GROUND_A"]
QUALITY = {}  # cleaning audit, written to outputs/data_quality.json

def cell_index(s):
    return s.str[1:].astype(int).to_numpy()

def load_terrain():
    raw = pd.read_csv(DATA / "core_reference/terrain.csv")
    d = raw.drop_duplicates("cell_id").copy()
    d.loc[d.elevation_unit == "ft", "elevation"] *= 0.3048
    d.loc[~d.fuel_density.between(0, 1), "fuel_density"] = np.nan
    d["i"] = cell_index(d.cell_id); d = d.sort_values("i")
    assert len(d) == N * N
    QUALITY["terrain"] = dict(rows=len(raw), duplicates=len(raw) - len(d),
        feet_converted=int((d.elevation_unit == "ft").sum()),
        fuel_imputed=int(d.fuel_density.isna().sum()), moisture_imputed=int(d.fuel_moisture.isna().sum()))
    out = {}
    for c in ["elevation", "fuel_density", "fuel_moisture"]:
        g = d[c].to_numpy(float).reshape(N, N)
        pad = np.pad(g, 2, constant_values=np.nan)
        win = np.lib.stride_tricks.sliding_window_view(pad, (5, 5))
        out[c] = np.where(np.isnan(g), np.nanmedian(win, axis=(2, 3)), g)
    out["burnable"] = (d.land_cover != "rock").to_numpy().reshape(N, N)
    out["land_cover"] = d.land_cover.to_numpy().reshape(N, N)
    return out

def load_thermal(scn):
    raw = pd.read_csv(DATA / "thermal_packets.csv")
    raw = raw[raw.scenario_id == scn]
    d = raw.drop_duplicates("packet_id").copy()
    v = d.thermal_value.where(d.thermal_value > -900)
    v = np.where(d.thermal_unit == "pct", v / 100, v)
    ok = (v >= 0) & (v <= 1)
    QUALITY[f"thermal_{scn}"] = dict(rows=len(raw), duplicates=len(raw) - len(d),
        missing=int(np.isnan(v).sum()), out_of_range=int((~ok & ~np.isnan(v)).sum()), kept=int(ok.sum()))
    d["v"] = v; d = d[ok]
    d["i"] = cell_index(d.cell_id)
    d["src"] = d.source_id.map({s: k for k, s in enumerate(SOURCES)})
    return d[["i", "src", "event_step", "available_step", "v", "quality_hint"]].reset_index(drop=True)

def load_weather(scn):
    raw = pd.read_csv(DATA / "weather_packets.csv")
    raw = raw[raw.scenario_id == scn]
    d = raw.drop_duplicates("packet_id").copy()
    d["ws"] = np.where(d.speed_unit == "km/h", d.wind_speed / 3.6, d.wind_speed)
    limits = dict(ws=(0, 40), wind_from_deg=(0, 360), temp_c=(-20, 60), humidity_pct=(0, 100))
    bad = {}
    for c, (lo, hi) in limits.items():
        m = d[c].notna() & ~d[c].between(lo, hi)
        bad[c] = int(m.sum()); d.loc[m, c] = np.nan
    QUALITY[f"weather_{scn}"] = dict(rows=len(raw), duplicates=len(raw) - len(d), invalid=bad)
    return d

def climatology():
    d = pd.read_csv(DATA / "core_reference/weather.csv").drop_duplicates()
    ws = np.where(d.speed_unit == "km/h", d.wind_speed / 3.6, d.wind_speed)
    r = np.radians(d.wind_from_deg)
    return np.array([np.nanmedian(-ws * np.sin(r)), np.nanmedian(-ws * np.cos(r))])

def wind_series(scn, cutoff, horizon=80):
    """(u east, v north) m/s per step using only packets that have ARRIVED by cutoff.
    Median over a 3-step window rejects outliers; after the last data we persist."""
    d = load_weather(scn)
    d = d[(d.available_step <= cutoff) & d.ws.notna() & d.wind_from_deg.notna()]
    r = np.radians(d.wind_from_deg.to_numpy())
    u, v, t = -d.ws.to_numpy() * np.sin(r), -d.ws.to_numpy() * np.cos(r), d.event_step.to_numpy()
    out = np.zeros((horizon, 2)); last = climatology()
    for s in range(horizon):
        m = (t >= s - 1) & (t <= s + 1)
        if s <= cutoff and m.sum() >= 3:
            last = np.array([np.median(u[m]), np.median(v[m])])
        out[s] = last
    return out
