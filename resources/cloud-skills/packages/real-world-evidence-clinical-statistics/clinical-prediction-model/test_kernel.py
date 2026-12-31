"""Tests for the clinical-prediction-model kernel.

Run with: python resources/skills/clinical-prediction-model/test_kernel.py
The dataset is simulated from a known logistic model with a fixed seed, so discrimination,
calibration and utility are checked against a known generating process.
"""

import math
import os
import sys
import unittest
import warnings

import numpy as np

warnings.filterwarnings("ignore")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kernel  # noqa: E402


def simulate(n=800, seed=20261010, beta=(-0.4, 0.8, -0.6)):
    rng = np.random.RandomState(seed)
    x1 = rng.normal(size=n)
    x2 = rng.normal(size=n)
    lp = beta[0] + beta[1] * x1 + beta[2] * x2
    p = 1.0 / (1.0 + np.exp(-lp))
    y = (rng.uniform(size=n) < p).astype(float)
    return y, [x1.tolist(), x2.tolist()], x1, x2


class RocTests(unittest.TestCase):
    def test_auc_above_chance_for_a_real_signal(self):
        y, x, _, _ = simulate()
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        self.assertGreater(fit["metrics"]["auc"], 0.7)
        self.assertIn("intercept", [t["term"] for t in fit["terms"]])

    def test_perfect_separation_gives_auc_one(self):
        y = [0, 0, 1, 1]
        p = [0.1, 0.2, 0.8, 0.9]
        self.assertAlmostEqual(kernel.pred_roc(y, p)["auc"], 1.0, places=10)

    def test_threshold_metrics_are_consistent(self):
        y = [0, 0, 1, 1]
        p = [0.1, 0.4, 0.6, 0.9]
        m = kernel.pred_threshold_metrics(y, p, 0.5)
        self.assertEqual(m["tp"], 2)
        self.assertEqual(m["tn"], 2)
        self.assertAlmostEqual(m["sensitivity"], 1.0, places=10)
        self.assertAlmostEqual(m["specificity"], 1.0, places=10)


class CalibrationTests(unittest.TestCase):
    def test_well_calibrated_model_has_slope_near_one(self):
        y, x, _, _ = simulate(n=1500)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        cal = kernel.pred_calibration(y, fit["fitted"])
        self.assertAlmostEqual(cal["calibration_slope"], 1.0, delta=0.25)
        self.assertAlmostEqual(cal["calibration_intercept"], 0.0, delta=0.25)

    def test_overconfident_predictions_have_slope_below_one(self):
        y, x, _, _ = simulate(n=1500)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        p = np.asarray(fit["fitted"], dtype=float)
        logit = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))
        over = 1.0 / (1.0 + np.exp(-2.5 * logit))
        cal = kernel.pred_calibration(y, over.tolist())
        self.assertLess(cal["calibration_slope"], 1.0)
        self.assertGreater(cal["calibration_slope"], 0.0)

    def test_hl_test_returns_bins(self):
        y, x, _, _ = simulate(n=500)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        cal = kernel.pred_calibration(y, fit["fitted"], n_bins=5)
        self.assertEqual(len(cal["bins"]), 5)
        self.assertTrue(math.isfinite(cal["hosmer_lemeshow_p"]))


class UtilityTests(unittest.TestCase):
    def test_model_beats_treat_all_in_the_middle_range(self):
        y, x, _, _ = simulate(n=1500)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        dca = kernel.pred_dca(y, fit["fitted"], thresholds=[0.2, 0.4, 0.6])
        mid = [r for r in dca["rows"] if r["threshold"] == 0.4][0]
        self.assertGreater(mid["net_benefit_model"], mid["net_benefit_treat_all"])

    def test_brier_between_zero_and_one(self):
        y, x, _, _ = simulate(n=400)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        self.assertGreater(kernel.pred_brier(y, fit["fitted"])["brier"], 0.0)
        self.assertLess(kernel.pred_brier(y, fit["fitted"])["brier"], 0.25)


class ValidationTests(unittest.TestCase):
    def test_corrected_auc_is_not_higher_than_apparent(self):
        y, x, _, _ = simulate(n=800)
        res = kernel.pred_bootstrap_auc(y, x, labels=["x1", "x2"], n_boot=120)
        self.assertGreater(res["bootstrap_runs"], 100)
        self.assertLessEqual(res["corrected_auc"], res["apparent_auc"] + 0.01)

    def test_risk_groups_partition_the_sample(self):
        y, x, _, _ = simulate(n=300)
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        groups = kernel.pred_risk_groups(fit["fitted"], n_groups=3)
        self.assertEqual(len(groups["groups"]), 3)
        self.assertEqual(sum(g["n"] for g in groups["groups"]), 300)


class NomogramAndReportingTests(unittest.TestCase):
    def test_nomogram_scales_the_largest_coefficient_to_100(self):
        y, x, _, _ = simulate(n=600, beta=(-0.2, 1.2, -0.3))
        fit = kernel.pred_logistic(y, x, labels=["x1", "x2"])
        nomo = kernel.pred_nomogram([{**t, "range": 1.0} for t in fit["terms"]])
        per_unit = {p["term"]: p["points_per_unit"] for p in nomo["points"]}
        self.assertGreater(per_unit["x1"], per_unit["x2"])

    def test_tripod_checklist_lists_external_validation(self):
        items = kernel.pred_tripod_checklist()
        self.assertIn("external_validation", items)
        self.assertIn("clinical_utility", items)


if __name__ == "__main__":
    unittest.main()