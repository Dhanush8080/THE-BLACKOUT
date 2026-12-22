"""Stochastic cellular-automaton fire model. Per-neighbour ignition odds are LEARNED from
historical_transitions.csv; geometry (slope, wind) comes from terrain + weather."""
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from .data import DATA, N, load_terrain

OFF = [(dr, dc) for dr in (-1, 0, 1) for dc in (-1, 0, 1) if dr or dc]  # target - source
FEATS = ["fuel_density", "moisture", "slope_deg", "wind_toward_target_ms", "distance_m"]

def fit_transition():
    d = pd.read_csv(DATA / "core_reference/historical_transitions.csv").drop_duplicates()
    d["moisture"] = d.moisture.fillna(d.moisture.median())
    tr, te = d[d.scenario_id % 5 != 0], d[d.scenario_id % 5 == 0]
    m = LogisticRegression(C=10, max_iter=2000).fit(tr[FEATS], tr.ignited_next_step)
    from sklearn.metrics import roc_auc_score, brier_score_loss
    p = m.predict_proba(te[FEATS])[:, 1]
    return m, dict(holdout_auc=float(roc_auc_score(te.ignited_next_step, p)),
                   holdout_brier=float(brier_score_loss(te.ignited_next_step, p)))

class FireModel:
    def __init__(self):
        t = load_terrain(); self.t = t
        m, self.metrics = fit_transition()
        w = m.coef_[0]; b = m.intercept_[0]
        self.w_wind = w[3]
        self.base, self.dirs = [], []
        for dr, dc in OFF:
            dist = 100 * np.hypot(dr, dc)
            src = np.roll(t["elevation"], (dr, dc), (0, 1))
            slope = np.clip(np.degrees(np.arctan((t["elevation"] - src) / dist)), -30, 30)
            z = b + w[0]*t["fuel_density"] + w[1]*t["fuel_moisture"] + w[2]*slope + w[4]*dist
            self.base.append(z.astype(np.float32))
            self.dirs.append((dc / np.hypot(dr, dc), dr / np.hypot(dr, dc)))  # (east, north)

    def step(self, burning, age, burnt, wind, scale, burn_steps, rng, block=None):
        """burning/burnt: (P,64,64) bool, updated copies returned. wind: (P,2). block: cells
        treated by crews (cannot ignite)."""
        P = burning.shape[0]
        survive = np.ones((P, N, N), np.float32)
        for k, (dr, dc) in enumerate(OFF):
            src = np.zeros_like(burning)
            src[:, max(dr,0):N+min(dr,0), max(dc,0):N+min(dc,0)] = \
                burning[:, max(-dr,0):N+min(-dr,0), max(-dc,0):N+min(-dc,0)]
            if not src.any():
                continue
            w = (wind[:, 0]*self.dirs[k][0] + wind[:, 1]*self.dirs[k][1]).astype(np.float32)
            z = self.base[k][None] + np.float32(self.w_wind) * w[:, None, None]
            p = scale[:, None, None] / (1 + np.exp(-z))
            survive *= np.where(src, 1 - np.clip(p, 0, .98), 1).astype(np.float32)
        can = ~burning & ~burnt & self.t["burnable"][None]
        if block is not None:
            can &= ~block
        new = can & (rng.random((P, N, N), np.float32) < 1 - survive)
        age = np.where(burning, age + 1, age)
        out = burning & (age >= burn_steps[:, None, None])
        burnt = burnt | out
        burning = (burning & ~out) | new
        age = np.where(new, 0, age)
        return burning, age, burnt
