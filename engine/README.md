# FIRELINE: Blackout
Wildfire state reconstruction, forecasting and containment under unreliable sensing. Runs offline.

## Run
    pip install -r requirements.txt      # once, before going offline
    python run_pipeline.py               # clean, calibrate, validate, blind forecasts (~8 min)
    python run_containment.py            # baseline vs optimised (~15 min on 2 cores)
    python build_dashboard.py            # outputs/dashboard.html, open in any browser

## Method
1. **Cleaning** (`fireline/data.py`): drop duplicate ids; ft to m; km/h to m/s; percent to fraction;
   sentinels and impossible values become missing; terrain gaps filled with the 5x5 median.
   Only packets with `available_step <= cutoff` are used.
2. **Physics + learned spread** (`sim.py`): 8-neighbour stochastic cellular automaton. Ignition odds per
   burning neighbour come from a logistic regression on `historical_transitions.csv`
   (fuel, moisture, slope, wind, distance). Spread scale and burn duration are fitted on CAL01.
3. **State reconstruction** (`assimilate.py`): particle filter. Hundreds of simulated fire histories
   are weighted by how well they explain the thermal packets. Sensor error tables are learned on CAL01.
   A per-source trust weight drops when a source disagrees with the ensemble more than the others.
4. **Calibration** (`fusion.py`): gradient boosting on ensemble probability + recent sensor evidence.
   Per target, the best of ensemble / boosted / average by CAL01 validation is used.
5. **Containment** (`planner.py`): crews build a closed firebreak around the footprint predicted
   T steps ahead, re-planning every 30 min. T and safety quantile are chosen by simulation on the
   crews' own belief ensemble; scoring uses a separate ensemble.

## Results
See `outputs/validation_summary.csv` and `outputs/intervention_comparison.csv`.
Six units from t=180 min, mean hectares affected at t=720 min:

| Scenario | No action | Nearest front | Optimised |
|---|---|---|---|
| CAL01 | 2968 | 2326 | 1726 |
| BLIND01 | 2973 | 2381 | 1726 |
| BLIND02 | 3017 | 2309 | 1793 |

## Assumptions
* Cell `Cnnnn` = row*64 + col, row northwards. Fire starts at C2015 (scenario catalog).
* The brief does not say what a crew action does. Here: travel in a straight line, treat up to
  `capacity_cells` nearby cells on arrival (they cannot ignite), then cool down. Crews avoid burning cells.
* Future wind is the last observed wind plus random variation.

## Limitations (state these to judges)
* **The optimised plan reduces burned area but does not contain the fire**: under 10% of simulated
  futures are out by 12 h, so no containment time is reported.
* Containment results come from our own simulator. They rank strategies; they are not real-world savings.
* Only one labelled scenario. Spread parameters are fitted on it, so leave-one-checkpoint-out scores
  are optimistic. Blind accuracy is unknown.
* Temperature and humidity are cleaned but not used by the spread model.
* Sensor trust is per source, not per region.
* Core `weather.csv` is used only as a fallback wind when packets are missing.
