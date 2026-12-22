"""Writes outputs/dashboard.html: one self-contained file, no server, no internet."""
import base64, json, pickle
from pathlib import Path
import numpy as np, pandas as pd
from fireline import data

OUT = Path(__file__).parent / "outputs"
b64 = lambda a: base64.b64encode(np.asarray(a, np.uint8).tobytes()).decode()
q = lambda p: b64(np.round(np.clip(p, 0, 1) * 255))

def main():
    t = data.load_terrain()
    M = pickle.load(open(OUT/"maps.pkl", "rb")); R = pickle.load(open(OUT/"runs.pkl", "rb"))
    norm = lambda a: (a - a.min()) / (a.max() - a.min())
    D = dict(terrain=dict(elev=q(norm(t["elevation"])), fuel=q(t["fuel_density"]),
                          moist=q(norm(t["fuel_moisture"])),
                          cover=b64(pd.Series(t["land_cover"].ravel()).map(
                              {"forest": 0, "grass": 1, "shrub": 2, "rock": 3}))),
             maps={}, wind={}, truth={}, runs={}, trust={})
    for (s, c), p in M["maps"].items():
        D["maps"].setdefault(s, {})[c] = [q(x) for x in p]
    for (s, c), tr in M["trust"].items():
        D["trust"].setdefault(s, {})[c] = [round(float(v), 2) for v in tr[-1][1:]]
    for s in ["CAL01", "BLIND01", "BLIND02"]:
        D["wind"][s] = np.round(data.wind_series(s, 84), 2).tolist()
    tr = pd.read_csv(data.DATA/"calibration_truth.csv"); tr["i"] = data.cell_index(tr.cell_id)
    for c, g in tr.sort_values("i").groupby("cutoff_step"):
        D["truth"][int(c)] = b64(g.burning_now*2 + (g.affected_now & (1 - g.burning_now)))
    for (s, name, n), r in R.items():
        h = r["hist"]
        D["runs"].setdefault(s, {})[f"{name}|{n}"] = dict(
            aff=[q(x) for x in h["affected"]], burn=[q(x) for x in h["burning"]],
            units=np.round(np.array(h["units"]), 1).tolist() if n else [],
            treat=b64(np.where(r["treat_step"] < 0, 255, r["treat_step"])),
            curve=[round(v, 1) for v in r["area_curve"]],
            kpi={k: r[k] for k in ["burned_ha","burned_p90","contained_share","containment_min","cells_treated","travel_km"]})
    D["quality"] = data.QUALITY if data.QUALITY else {}
    D["quality"] = json.loads((OUT/"data_quality.json").read_text())
    D["valid"] = pd.read_csv(OUT/"validation_summary.csv").round(4).to_dict("records")
    html = (Path(__file__).parent/"dashboard_template.html").read_text()
    (OUT/"dashboard.html").write_text(html.replace("/*DATA*/null", json.dumps(D)))

if __name__ == "__main__":
    main()
