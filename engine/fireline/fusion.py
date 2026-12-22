"""Stacked correction: physics-ensemble probability + recent sensor evidence -> calibrated probability."""
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from .data import N

def box(a, r):
    pad = np.pad(a, r, mode="edge")
    return np.lib.stride_tricks.sliding_window_view(pad, (2*r+1, 2*r+1)).mean((2, 3))

def features(model, st, ens):
    o, c = st["obs"], st["cutoff"]
    f = [*ens, *[box(e, 2) for e in ens]]
    for lo in (2, 8, 80):
        m = o[o.event_step >= c - lo]
        s, n, mx = np.zeros(N*N), np.zeros(N*N), np.zeros(N*N)
        np.add.at(s, m.i, m.v); np.add.at(n, m.i, 1); np.maximum.at(mx, m.i, m.v)
        s, n, mx = s.reshape(N, N), n.reshape(N, N), mx.reshape(N, N)
        for r in (1, 3):
            f.append(box(s, r) / np.maximum(box(n, r), 1e-9))
        f += [np.where(n > 0, mx, -1), n, box((s > .5*n) & (n > 0), 2)]
    rr, cc = np.mgrid[0:N, 0:N]
    wu, wv = st["wind"][c]; norm = np.hypot(wu, wv) + 1e-9
    f += [np.hypot(rr-31, cc-31), ((cc-31)*wu + (rr-31)*wv) / norm,
          model.t["fuel_density"], model.t["fuel_moisture"], model.t["elevation"], np.full((N, N), c)]
    return np.stack([x.astype(float) for x in f], -1).reshape(N*N, -1)

def make():
    return HistGradientBoostingClassifier(max_iter=120, learning_rate=.04, max_leaf_nodes=15,
                                          min_samples_leaf=80, l2_regularization=2.0, random_state=0)
