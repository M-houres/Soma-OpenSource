"""Tests for the diagnostic-accuracy kernel.

Run with: python resources/skills/diagnostic-accuracy/test_kernel.py
The 2x2 panel and pooling are checked against tables whose values are exact by hand; the SROC
curve is checked to lie in the unit square and to rank a better test above a worse one.
"""

import math
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kernel  # noqa: E402


class PanelTests(unittest.TestCase):
    def test_two_by_two_panel_is_exact(self):
        panel = kernel.dx_pair(90, 10, 10, 90)
        self.assertAlmostEqual(panel["sensitivity"], 0.9, places=10)
        self.assertAlmostEqual(panel["specificity"], 0.9, places=10)
        self.assertAlmostEqual(panel["lr_positive"], 9.0, places=10)
        self.assertAlmostEqual(panel["lr_negative"], 1.0 / 9.0, places=10)
        self.assertAlmostEqual(panel["diagnostic_odds_ratio"], 81.0, places=10)
        self.assertAlmostEqual(panel["youden_index"], 0.8, places=10)

    def test_perfect_test_has_infinite_likelihood_ratio(self):
        panel = kernel.dx_pair(50, 0, 0, 50)
        self.assertAlmostEqual(panel["sensitivity"], 1.0, places=10)
        self.assertEqual(panel["lr_positive"], float("inf"))

    def test_prevalence_reflects_the_margins(self):
        panel = kernel.dx_pair(30, 20, 20, 30)
        self.assertAlmostEqual(panel["prevalence"], 0.5, places=10)


class PoolingTests(unittest.TestCase):
    STUDIES = [
        {"tp": 90, "fp": 10, "fn": 10, "tn": 90},
        {"tp": 80, "fp": 20, "fn": 20, "tn": 80},
        {"tp": 85, "fp": 15, "fn": 15, "tn": 85},
    ]

    def test_pooled_sens_spec_bracket_the_study_values(self):
        res = kernel.dx_pool(self.STUDIES)
        self.assertAlmostEqual(res["sensitivity"], 0.85, delta=0.05)
        self.assertAlmostEqual(res["specificity"], 0.85, delta=0.05)
        self.assertLess(res["sensitivity_ci_low"], res["sensitivity"])
        self.assertGreater(res["sensitivity_ci_high"], res["sensitivity"])

    def test_dor_is_consistent_with_likelihood_ratios(self):
        res = kernel.dx_pool(self.STUDIES)
        self.assertAlmostEqual(res["dor"], res["lr_positive"] / res["lr_negative"], places=6)

    def test_perfect_study_is_dropped_rather_than_crashing(self):
        res = kernel.dx_pool(self.STUDIES + [{"tp": 50, "fp": 0, "fn": 0, "tn": 50}])
        self.assertGreaterEqual(res["k"], 3)


class SrocTests(unittest.TestCase):
    def _studies(self):
        return [
            {"tp": 90, "fp": 10, "fn": 10, "tn": 90},
            {"tp": 88, "fp": 12, "fn": 12, "tn": 88},
            {"tp": 92, "fp": 8, "fn": 8, "tn": 92},
            {"tp": 85, "fp": 15, "fn": 15, "tn": 85},
        ]

    def test_sroc_auc_is_in_the_unit_interval(self):
        res = kernel.dx_sroc_moses(self._studies())
        self.assertGreater(res["auc"], 0.5)
        self.assertLessEqual(res["auc"], 1.0)

    def test_better_test_has_higher_sroc_auc(self):
        good = kernel.dx_sroc_moses(self._studies())["auc"]
        worse = kernel.dx_sroc_moses([
            {"tp": 70, "fp": 30, "fn": 30, "tn": 70},
            {"tp": 68, "fp": 32, "fn": 32, "tn": 68},
            {"tp": 72, "fp": 28, "fn": 28, "tn": 72},
            {"tp": 65, "fp": 35, "fn": 35, "tn": 65},
        ])["auc"]
        self.assertGreater(good, worse)

    def test_degenerate_input_is_rejected(self):
        with self.assertRaises(ValueError):
            kernel.dx_sroc_moses([{"tp": 10, "fp": 0, "fn": 0, "tn": 10}])

    def test_varying_operating_points_identify_the_slope(self):
        studies = [
            {"tp": 95, "fp": 40, "fn": 5, "tn": 60},
            {"tp": 90, "fp": 25, "fn": 10, "tn": 75},
            {"tp": 80, "fp": 12, "fn": 20, "tn": 88},
            {"tp": 70, "fp": 6, "fn": 30, "tn": 94},
        ]
        res = kernel.dx_sroc_moses(studies)
        self.assertGreater(res["auc"], 0.5)
        self.assertNotAlmostEqual(res["b"], 0.0, places=3)

    def test_constant_threshold_falls_back_to_a_symmetric_curve(self):
        res = kernel.dx_sroc_moses([
            {"tp": 90, "fp": 10, "fn": 10, "tn": 90},
            {"tp": 92, "fp": 8, "fn": 8, "tn": 92},
        ])
        self.assertAlmostEqual(res["b"], 0.0, places=10)
        self.assertGreater(res["auc"], 0.5)


class ContinuousScoreTests(unittest.TestCase):
    def test_auc_is_one_for_a_separating_marker(self):
        y = [0, 0, 1, 1]
        score = [0.1, 0.2, 0.8, 0.9]
        self.assertAlmostEqual(kernel.dx_roc_auc(y, score)["auc"], 1.0, places=10)

    def test_stard_checklist_mentions_blinding(self):
        checklist = kernel.dx_stard_checklist()
        self.assertIn("blinding", checklist["index"] if "index" in checklist else checklist["test"])


if __name__ == "__main__":
    unittest.main()