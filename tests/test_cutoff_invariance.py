"""Causal cutoff invariance test: future-arriving packets cannot change results."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest import mock

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[1]
ENGINE_DIR = PROJECT_ROOT / "engine"
sys.path.insert(0, str(ENGINE_DIR))

from fireline import assimilate, data, sim  # noqa: E402


class CutoffInvarianceTest(unittest.TestCase):
    """Mutates thermal and weather packets arriving after cutoff and verifies bit-identical outputs."""

    def test_mutating_post_cutoff_packets_leaves_filter_and_forecast_identical(self) -> None:
        cutoff = 18
        scenario = "CAL01"
        model = sim.FireModel()
        loglik = assimilate.learn_sensor_model()

        orig_th = data.load_thermal(scenario)
        orig_wx = data.load_weather(scenario)

        # Heavily corrupt every packet with available_step > cutoff
        corrupted_th = orig_th.copy()
        late_th = corrupted_th["available_step"] > cutoff
        self.assertTrue(bool(late_th.any()), "Expected post-cutoff thermal packets to exist.")
        corrupted_th.loc[late_th, "v"] = 0.999
        corrupted_th.loc[late_th, "quality_hint"] = 1.0
        corrupted_th.loc[late_th, "event_step"] = 1

        corrupted_wx = orig_wx.copy()
        late_wx = corrupted_wx["available_step"] > cutoff
        self.assertTrue(bool(late_wx.any()), "Expected post-cutoff weather packets to exist.")
        corrupted_wx.loc[late_wx, "ws"] = 39.0
        corrupted_wx.loc[late_wx, "wind_from_deg"] = 180.0

        # Baseline run
        st_base = assimilate.run_filter(
            model, scenario, cutoff, loglik, scale=0.8, burn_steps=9, P=40, seed=7
        )
        fc_base = assimilate.forecast(model, st_base, rng_seed=11)

        # Corrupted future-arrival run
        with (
            mock.patch.object(data, "load_thermal", return_value=corrupted_th),
            mock.patch.object(data, "load_weather", return_value=corrupted_wx),
            mock.patch.object(assimilate, "load_thermal", return_value=corrupted_th),
        ):
            st_mod = assimilate.run_filter(
                model, scenario, cutoff, loglik, scale=0.8, burn_steps=9, P=40, seed=7
            )
            fc_mod = assimilate.forecast(model, st_mod, rng_seed=11)

        np.testing.assert_array_equal(fc_base, fc_mod)
        np.testing.assert_array_equal(st_base["burning"], st_mod["burning"])
        np.testing.assert_array_equal(st_base["burnt"], st_mod["burnt"])
        np.testing.assert_array_equal(st_base["wind"], st_mod["wind"])
        self.assertEqual(st_base["trust"], st_mod["trust"])


if __name__ == "__main__":
    unittest.main()
