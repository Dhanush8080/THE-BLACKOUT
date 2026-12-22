"""Baseline vs optimised intervention under identical initial conditions and random numbers."""
import json, pickle
from pathlib import Path
import numpy as np, pandas as pd
from fireline import data, sim, assimilate, planner

OUT = Path(__file__).parent / "outputs"

def run_scenario(scn):
    model = sim.FireModel(); card = json.loads((OUT/"model_card.json").read_text())
    loglik = assimilate.learn_sensor_model()
    START, END = 18, 72
    args = (model, scn, START, loglik, card["spread_scale"], card["burn_steps"])
    belief = assimilate.run_filter(*args, P=64, seed=0)     # what the crews know; also CHOOSES the plan
    worlds = assimilate.run_filter(*args, P=100, seed=123)  # independent futures, used only to SCORE
    winds = data.wind_series(scn, 84)
    rows, runs = [], {}
    for n in (2, 4, 6):
        cands = []
        for T in (12, 18, 24, 30):
            for q in (.1, .3):
                r = planner.simulate(model, belief, belief, winds, START, END, planner.Ring(T, q), n)
                cands.append((r["burned_ha"], T, q))
        _, T, q = min(cands)
        for label, strat in [("no_action", None), ("nearest_front", planner.Nearest()), ("optimised", planner.Ring(T, q))]:
            if strat is None and n != 6: continue
            k = 0 if strat is None else n
            r = planner.simulate(model, worlds, belief, winds, START, END, strat, n, record=True)
            rows.append(dict(scenario=scn, units=k, strategy=label, lead_T=T if label == "optimised" else None,
                             **{m: r[m] for m in ["burned_ha","burned_p90","contained_share",
                                "containment_min","cells_treated","travel_km"]}))
            runs[(scn, label, k)] = r
            print(rows[-1], flush=True)
    return rows, runs

def main():
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor() as ex:
        res = list(ex.map(run_scenario, ["CAL01", "BLIND01", "BLIND02"]))
    pd.DataFrame([x for r, _ in res for x in r]).to_csv(OUT/"intervention_comparison.csv", index=False)
    with open(OUT/"runs.pkl", "wb") as f:
        pickle.dump({k: v for _, r in res for k, v in r.items()}, f)

if __name__ == "__main__":
    main()
