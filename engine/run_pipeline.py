"""Calibrate on CAL01, validate, then produce blind forecasts. Offline, deterministic."""
import json, pickle
from pathlib import Path
import numpy as np, pandas as pd
from sklearn.metrics import brier_score_loss, roc_auc_score
from fireline import data, sim, assimilate, fusion

OUT = Path(__file__).parent / "outputs"; OUT.mkdir(exist_ok=True)
TARGETS = ["burning_now", "affected_now", "new_affected_3", "new_affected_6"]
CUTS = [18, 30, 42, 54, 66]

def main():
    model = sim.FireModel()
    loglik = assimilate.learn_sensor_model()
    truth = pd.read_csv(data.DATA / "calibration_truth.csv")
    truth["i"] = data.cell_index(truth.cell_id)
    truth = truth.sort_values(["cutoff_step", "i"])
    Y = {c: truth[truth.cutoff_step == c][TARGETS].to_numpy() for c in CUTS}

    print("1/4 calibrating spread scale and burn duration on CAL01 ...")
    grid = []
    for scale in (.3, .45, .6, .8, 1.0, 1.3):
        for bs in (7, 9, 11):
            err = 0
            for c in (30, 54):
                st = assimilate.run_filter(model, "CAL01", c, loglik, scale, bs, P=200)
                ens = assimilate.forecast(model, st).reshape(4, -1).T
                err += ((ens - Y[c])**2).mean()
            grid.append((err / 2, scale, bs))
            print(f"    scale={scale} burn_steps={bs} brier={err/2:.4f}", flush=True)
    _, scale, bs = min(grid)

    print("2/4 running filter on CAL01 checkpoints ...")
    X, E = {}, {}
    for c in CUTS:
        st = assimilate.run_filter(model, "CAL01", c, loglik, scale, bs)
        E[c] = assimilate.forecast(model, st)
        X[c] = fusion.features(model, st, E[c])

    print("3/4 leave-one-checkpoint-out validation ...")
    # sensor model is refit without the held-out checkpoint so its labels are not reused
    rows = []
    for c in CUTS:
        ll = assimilate.learn_sensor_model([k for k in CUTS if k != c])
        st = assimilate.run_filter(model, "CAL01", c, ll, scale, bs)
        ens = assimilate.forecast(model, st); xc = fusion.features(model, st, ens)
        o = st["obs"]; o = o[o.event_step >= c - 2]
        naive = np.full(4096, 0.0); n = np.zeros(4096)
        np.add.at(naive, o.i, o.v); np.add.at(n, o.i, 1); naive = np.where(n > 0, naive/np.maximum(n, 1), 0)
        for t, name in enumerate(TARGETS):
            ytr = np.concatenate([Y[k][:, t] for k in CUTS if k != c])
            clf = fusion.make().fit(np.vstack([X[k] for k in CUTS if k != c]), ytr)
            pf = clf.predict_proba(xc)[:, 1]
            preds = {"physics_ensemble": ens[t].ravel(), "fused": pf,
                     "blend": .5*ens[t].ravel() + .5*pf}
            if t == 0: preds["raw_thermal_baseline"] = naive
            preds["base_rate_baseline"] = np.full(4096, ytr.mean())
            for k, p in preds.items():
                y = Y[c][:, t]
                rows.append(dict(checkpoint=c, target=name, method=k, brier=brier_score_loss(y, p),
                                 auc=roc_auc_score(y, p) if y.min() != y.max() else np.nan))
    val = pd.DataFrame(rows)
    val.to_csv(OUT / "validation_by_checkpoint.csv", index=False)
    summ = val.groupby(["target", "method"])[["brier", "auc"]].mean()
    print(summ.round(4).to_string())
    summ.to_csv(OUT / "validation_summary.csv")
    best = {t: summ.loc[t].drop(index=["raw_thermal_baseline", "base_rate_baseline"],
                                errors="ignore").brier.idxmin() for t in TARGETS}
    print("selected per target:", best)

    print("4/4 blind forecasts ...")
    clfs = [fusion.make().fit(np.vstack([X[c] for c in CUTS]),
                              np.concatenate([Y[c][:, t] for c in CUTS])) for t in range(4)]
    preds, maps, trust = [], {}, {}
    cps = pd.read_csv(data.DATA / "checkpoints.csv")
    for scn in ["CAL01", "BLIND01", "BLIND02"]:
        for c in cps[cps.scenario_id == scn].cutoff_step:
            st = assimilate.run_filter(model, scn, c, loglik, scale, bs)
            ens = assimilate.forecast(model, st); x = fusion.features(model, st, ens)
            p = []
            for t, name in enumerate(TARGETS):
                e, f = ens[t].ravel(), clfs[t].predict_proba(x)[:, 1]
                p.append({"physics_ensemble": e, "fused": f, "blend": .5*e + .5*f}[best[name]])
            p = np.clip(np.stack(p), 0, 1)
            # physical consistency
            burn = model.t["burnable"].ravel(); p *= burn
            p[1] = np.maximum(p[1], p[0]); p[2] = np.minimum(p[2], 1 - p[1]); p[3] = np.clip(p[3], p[2], 1 - p[1])
            maps[(scn, int(c))] = p.astype(np.float32)
            trust[(scn, int(c))] = st["trust"]
            if scn != "CAL01":
                preds.append(pd.DataFrame(dict(scenario_id=scn, cutoff_step=c,
                    cell_id=[f"C{i:04d}" for i in range(4096)], p_burning_now=p[0], p_affected_now=p[1],
                    p_new_affected_30min=p[2], p_new_affected_60min=p[3])))
            print(f"    {scn} t={c}: expected affected cells {p[1].sum():.0f}", flush=True)
    pd.concat(preds).to_csv(OUT / "blind_predictions.csv", index=False, float_format="%.5f")
    with open(OUT / "maps.pkl", "wb") as fh:
        pickle.dump(dict(maps=maps, trust=trust), fh)
    (OUT / "data_quality.json").write_text(json.dumps(data.QUALITY, indent=1))
    (OUT / "model_card.json").write_text(json.dumps(dict(transition_model=model.metrics,
        spread_scale=scale, burn_steps=bs, selected=best), indent=1))

if __name__ == "__main__":
    main()
