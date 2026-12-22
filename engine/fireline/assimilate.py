"""Particle filter: an ensemble of fire histories, re-weighted by noisy thermal packets.
Sensor likelihoods are learned on CAL01 only. Source trust is updated online."""
import numpy as np, pandas as pd
from .data import N, DATA, load_thermal, wind_series, cell_index

BINS = np.array([0, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.0001])

def learn_sensor_model(cutoffs=(18, 30, 42, 54, 66)):
    """log P(value bin | source, state) with state 0 unburnt, 1 burning, 2 burnt."""
    th = load_thermal("CAL01")
    tr = pd.read_csv(DATA / "calibration_truth.csv"); tr["i"] = cell_index(tr.cell_id)
    cnt = np.ones((4, 3, len(BINS) - 1))
    for c in cutoffs:
        g = tr[tr.cutoff_step == c].sort_values("i")
        state = np.where(g.burning_now == 1, 1, np.where(g.affected_now == 1, 2, 0))
        o = th[(th.event_step >= c - 1) & (th.event_step <= c)]
        np.add.at(cnt, (o.src.to_numpy(), state[o.i.to_numpy()],
                        np.digitize(o.v, BINS) - 1), 1)
    return np.log(cnt / cnt.sum(2, keepdims=True)).astype(np.float32)

def run_filter(model, scn, cutoff, loglik, scale=1.0, burn_steps=8, P=600, temper=0.08, seed=0):
    rng = np.random.default_rng(seed)
    th = load_thermal(scn)
    th = th[(th.available_step <= cutoff) & (th.event_step <= cutoff)]   # no look-ahead
    wind = wind_series(scn, cutoff)
    burning = np.zeros((P, N, N), bool); burnt = burning.copy()
    age = np.zeros((P, N, N), np.int16)
    burning[:, 31, 31] = True                                            # C2015 ignition
    sc = (scale * np.exp(rng.normal(0, .25, P))).astype(np.float32)
    bd = np.maximum(2, rng.poisson(burn_steps, P)).astype(np.int16)
    bias = np.radians(rng.normal(0, 10, P)); gain = np.exp(rng.normal(0, .15, P))
    trust = np.ones(4); trust_log = []
    by_step = {s: g for s, g in th.groupby("event_step")}
    for s in range(1, cutoff + 1):
        wu, wv = wind[s - 1]
        pw = np.stack([gain*(wu*np.cos(bias) - wv*np.sin(bias)),
                       gain*(wu*np.sin(bias) + wv*np.cos(bias))], 1)
        burning, age, burnt = model.step(burning, age, burnt, pw, sc, bd, rng)
        if s not in by_step:
            continue
        g = by_step[s]
        o_i, o_src = g.i.to_numpy(), g.src.to_numpy()
        o_bin = np.digitize(g.v, BINS) - 1
        state = (burning + 2*burnt).reshape(P, -1)[:, o_i]               # (P, n_obs)
        ll = loglik[o_src, state, o_bin]                                 # (P, n_obs)
        # online trust: how well each source agrees with the ensemble, relative to the others
        fit = ll.mean(0)
        src_fit = np.array([fit[o_src == k].mean() if (o_src == k).any() else np.nan for k in range(4)])
        rel = np.exp(2.0 * (src_fit - np.nanmean(src_fit)))
        trust = np.where(np.isnan(rel), trust, .8*trust + .2*np.clip(rel, .2, 1.5))
        trust_log.append([s] + trust.tolist())
        w = trust[o_src] * (0.5 + 0.5*g.quality_hint.to_numpy())
        lw = temper * (ll * w[None].astype(np.float32)).sum(1)
        p = np.exp(lw - lw.max()); p /= p.sum()
        if 1 / (p**2).sum() < P / 2:
            idx = np.searchsorted(np.cumsum(p), (rng.random() + np.arange(P)) / P).clip(0, P-1)
            burning, age, burnt = burning[idx], age[idx], burnt[idx]
            sc = (sc[idx] * np.exp(rng.normal(0, .06, P))).astype(np.float32)
            bd, bias, gain = bd[idx], bias[idx] + rng.normal(0, .03, P), gain[idx]
    return dict(burning=burning, age=age, burnt=burnt, scale=sc, burn_steps=bd, bias=bias,
                gain=gain, wind=wind, trust=trust_log, cutoff=cutoff, obs=th)

def forecast(model, st, rng_seed=1):
    """Ensemble probabilities: burning now, affected now, newly affected in 30 / 60 min."""
    rng = np.random.default_rng(rng_seed)
    b, a, x = st["burning"], st["age"], st["burnt"]
    now = b | x
    out = [b.mean(0), now.mean(0)]
    P = len(b)
    for k in range(1, 7):
        wu, wv = st["wind"][st["cutoff"]]
        bias, gain = st["bias"] + rng.normal(0, .15, P), st["gain"]
        pw = np.stack([gain*(wu*np.cos(bias) - wv*np.sin(bias)),
                       gain*(wu*np.sin(bias) + wv*np.cos(bias))], 1)
        b, a, x = model.step(b, a, x, pw, st["scale"], st["burn_steps"], rng)
        if k in (3, 6):
            out.append(((b | x) & ~now).mean(0))
    return np.stack(out)      # (4,64,64)
