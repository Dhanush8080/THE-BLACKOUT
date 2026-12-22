"""Containment planning for the supplied units.
ASSUMPTIONS (the brief does not define crew actions): straight-line travel at unit speed; on arrival a
unit treats up to capacity_cells cells in one 10-min step (treated cells can never ignite); it then
waits cooldown_min; crews never treat or end on an actively burning cell."""
import numpy as np, pandas as pd
from .data import DATA, N, cell_index

def load_units(n=6):
    d = pd.read_csv(DATA / "core_reference/resources.csv").head(n)
    i = cell_index(d.start_cell)
    return [dict(id=r.unit_id, pos=np.array([i[k]//N, i[k] % N], float), speed=r.speed_m_per_min,
                 cap=int(r.capacity_cells), cool=int(np.ceil(r.cooldown_min/10)), wait=0, task=None,
                 dist=0.0, treated=0) for k, r in enumerate(d.itertuples())]

def dilate(m):
    p = np.pad(m, 1)
    return np.logical_or.reduce([p[1+a:N+1+a, 1+b:N+1+b] for a in (-1,0,1) for b in (-1,0,1)])

def arrival_field(model, world, wind, horizon=45, q=.3, seed=5, block=None):
    """Per cell: the step offset by which a fraction q of belief particles would have been reached."""
    rng = np.random.default_rng(seed)
    b, a, x = world["burning"].copy(), world["age"].copy(), world["burnt"].copy()
    first = np.where(b | x, 0, horizon + 1).astype(np.int16)
    for k in range(1, horizon + 1):
        b, a, x = model.step(b, a, x, wind_of(world, wind), world["scale"], world["burn_steps"], rng,
                             block=None if block is None else block[None])
        first = np.where((first > horizon) & b, k, first)
    return np.quantile(first, q, axis=0)

def wind_of(world, w):
    wu, wv = w
    c, s, g = np.cos(world["bias"]), np.sin(world["bias"]), world["gain"]
    return np.stack([g*(wu*c - wv*s), g*(wu*s + wv*c)], 1)

class Ring:
    """Closed firebreak around the footprint the belief ensemble predicts T steps ahead.
    Re-plans from the current belief: if a planned cell is lost, the ring is moved outward."""
    name = "optimised"
    def __init__(self, T, q=.2):
        self.T, self.q, self.ring = T, q, None
    def plan(self, model, belief, wind, now, treated):
        aff = belief["burning"] | belief["burnt"]
        arr = arrival_field(model, belief, wind, q=self.q, block=treated)
        if self.ring is None:
            self.deadline = now + self.T
        lead = max(self.deadline - now, 5)
        now_aff = aff.mean(0) > self.q
        while True:
            core = (arr <= lead) | now_aff
            ring = dilate(core) & ~core & model.t["burnable"]
            lost = self.ring is not None and (self.ring & ~treated & now_aff).any()
            if not lost or lead > 40:
                break
            lead += 6; self.ring = None
        if self.ring is None or lost:
            self.ring, self.deadline = ring, now + lead
        self.slack_time = arr
        self.planned_at = now
    def target(self, u, p_aff, treated, claimed, now):
        cells = np.argwhere(self.ring & ~treated & ~claimed & (p_aff < .5))
        if not len(cells):
            return None
        d = np.hypot(*(cells - u["pos"]).T)
        eta = np.ceil(d*100 / (u["speed"]*10))
        slack = self.slack_time[cells[:, 0], cells[:, 1]] - (now - self.planned_at) - eta
        first = cells[np.argmin(np.maximum(slack, 0) + 1.5*eta + np.where(slack < 0, 100, 0))]
        near = np.hypot(*(cells - first).T)
        order = np.argsort(near)
        return cells[order[near[order] <= u["cap"]][:u["cap"]]]

class Nearest:
    """Baseline: each unit attacks the closest edge of the fire it can see."""
    name = "nearest_front"
    def target(self, u, p_aff, treated, claimed, now):
        active = self.p_burn > .3
        cells = np.argwhere(dilate(active) & ~active & ~treated & ~claimed & (p_aff < .5))
        if not len(cells):
            return None
        first = cells[np.argmin(np.hypot(*(cells - u["pos"]).T))]
        return cells[np.argsort(np.hypot(*(cells - first).T))[:u["cap"]]]

def simulate(model, world, belief, winds, start, end, strategy, n_units, seed=11, record=False):
    """world scores the plan; belief (a separate ensemble) is ALL the crews can see.
    Both use only the wind observed so far."""
    rng, brng = np.random.default_rng(seed), np.random.default_rng(seed + 991)
    b, a, x = world["burning"].copy(), world["age"].copy(), world["burnt"].copy()
    view = dict(belief)
    units = load_units(n_units) if strategy else []
    treated = np.zeros((N, N), bool); treat_step = np.full((N, N), -1)
    hist = dict(affected=[(b | x).mean(0)], burning=[b.mean(0)], units=[[u["pos"].tolist() for u in units]])
    area = [(b | x).sum((1, 2))]; active = [b.sum((1, 2))]
    for s in range(start + 1, end + 1):
        now = s - 1
        p_burn = view["burning"].mean(0); p_aff = (view["burning"] | view["burnt"]).mean(0)
        claimed = np.zeros((N, N), bool)
        for u in units:
            if u["task"] is not None:
                claimed[u["task"][:, 0], u["task"][:, 1]] = True
        if isinstance(strategy, Ring) and (now - start) % 3 == 0:
            strategy.plan(model, view, winds[now], now, treated)
        if isinstance(strategy, Nearest):
            strategy.p_burn = p_burn
        for u in units:
            if u["wait"] > 0:
                u["wait"] -= 1; continue
            if u["task"] is None:
                t = strategy.target(u, p_aff, treated, claimed, now)
                if t is None: continue
                u["task"] = t; claimed[t[:, 0], t[:, 1]] = True
            goal = u["task"][0]; vec = goal - u["pos"]; d = np.hypot(*vec); reach = u["speed"]*10/100
            if d > reach:
                u["pos"] += vec/d*reach; u["dist"] += reach*.1
            else:
                u["pos"] = goal.astype(float); u["dist"] += d*.1
                r, c = u["task"].T
                ok = (p_aff[r, c] < .5) & ~treated[r, c]
                treated[r[ok], c[ok]] = True; treat_step[r[ok], c[ok]] = s
                u["treated"] += int(ok.sum()); u["task"] = None; u["wait"] = u["cool"]
        b, a, x = model.step(b, a, x, wind_of(world, winds[now]), world["scale"],
                             world["burn_steps"], rng, block=treated[None])
        vb, va, vx = model.step(view["burning"], view["age"], view["burnt"], wind_of(view, winds[now]),
                                view["scale"], view["burn_steps"], brng, block=treated[None])
        view.update(burning=vb, age=va, burnt=vx)
        area.append((b | x).sum((1, 2))); active.append(b.sum((1, 2)))
        if record:
            hist["affected"].append((b | x).mean(0)); hist["burning"].append(b.mean(0))
            hist["units"].append([u["pos"].tolist() for u in units])
    area, active = np.stack(area, 1), np.stack(active, 1)
    out = np.array([np.argmax(r == 0) if (r == 0).any() else -1 for r in active])
    res = dict(burned_ha=float(area[:, -1].mean()),       # one 100 m cell = 1 ha
               burned_p90=float(np.quantile(area[:, -1], .9)),
               contained_share=float((out >= 0).mean()),
               containment_min=float(np.median(out[out >= 0])*10) if (out >= 0).mean() > .5 else None,
               cells_treated=int(sum(u["treated"] for u in units)),
               travel_km=float(sum(u["dist"] for u in units)),
               area_curve=area.mean(0).tolist())
    if record:
        res["hist"] = hist; res["treat_step"] = treat_step
    return res
