"""Tests for the meta-analysis kernel.

Run with: python resources/skills/meta-analysis/test_kernel.py
The pooling code is checked against a two-study design whose fixed-effect, Q, tau^2 and
random-effects values are hand-computable, so a regression in the estimator fails loudly.
"""

import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kernel  # noqa: E402


class EffectSizeTests(unittest.TestCase):
    def test_odds_ratio_matches_hand_calculation(self):
        eff = kernel.ma_effect_from_2x2(10, 100, 20, 100, measure="OR")
        self.assertAlmostEqual(eff["y"], math.log(0.4444444444), places=8)
        self.assertAlmostEqual(eff["se"], math.sqrt(0.1736111111), places=8)

    def test_risk_ratio_matches_hand_calculation(self):
        eff = kernel.ma_effect_from_2x2(10, 100, 20, 100, measure="RR")
        self.assertAlmostEqual(eff["y"], math.log(0.5), places=8)

    def test_risk_difference_is_identity_scale(self):
        eff = kernel.ma_effect_from_2x2(10, 100, 20, 100, measure="RD")
        self.assertAlmostEqual(eff["y"], -0.10, places=10)
        self.assertEqual(eff["scale"], "identity")

    def test_zero_cell_requires_correction(self):
        with self.assertRaises(ValueError):
            kernel.ma_effect_from_2x2(0, 100, 20, 100, measure="OR")
        eff = kernel.ma_effect_from_2x2(0, 100, 20, 100, measure="OR", correction=0.5)
        self.assertTrue(math.isfinite(eff["y"]))

    def test_mean_difference_and_hedges_g(self):
        md = kernel.ma_effect_from_means(10.0, 2.0, 50, 8.0, 2.0, 50, measure="MD")
        self.assertAlmostEqual(md["y"], 2.0, places=10)
        self.assertAlmostEqual(md["se"], math.sqrt(0.16), places=10)
        smd = kernel.ma_effect_from_means(10.0, 2.0, 50, 8.0, 2.0, 50, measure="SMD")
        # sp^2 = 4, d = 1.0, J = 1 - 3/(4*100-9) = 1 - 3/391
        expected_g = 1.0 * (1.0 - 3.0 / 391.0)
        self.assertAlmostEqual(smd["y"], expected_g, places=10)
        self.assertAlmostEqual(smd["cohen_d"], 1.0, places=10)

    def test_fisher_z_correlation(self):
        eff = kernel.ma_effect_from_correlation(0.5, 30)
        self.assertAlmostEqual(eff["y"], math.atanh(0.5), places=10)
        self.assertAlmostEqual(eff["se"], 1.0 / math.sqrt(27.0), places=10)


class PoolingTests(unittest.TestCase):
    EFFECTS = [
        {"y": 0.5, "se": 0.2, "label": "A"},
        {"y": 1.0, "se": 0.2, "label": "B"},
    ]

    def test_fixed_effect_is_inverse_variance_weighted(self):
        res = kernel.ma_pool(self.EFFECTS, method="DL")
        self.assertAlmostEqual(res["fixed"]["estimate"], 0.75, places=10)
        self.assertAlmostEqual(res["fixed"]["se"], math.sqrt(1.0 / 50.0), places=10)

    def test_heterogeneity_and_tau2_dl(self):
        res = kernel.ma_pool(self.EFFECTS, method="DL")
        self.assertAlmostEqual(res["q"], 3.125, places=10)
        self.assertAlmostEqual(res["tau2"], 0.085, places=10)
        self.assertAlmostEqual(res["random"]["estimate"], 0.75, places=10)
        self.assertAlmostEqual(res["random"]["se"], 0.25, places=10)
        # I^2 = (Q - df)/Q
        self.assertAlmostEqual(res["i2"], (3.125 - 1.0) / 3.125 * 100.0, places=8)

    def test_random_effects_methods_agree_when_tau2_is_similar(self):
        dl = kernel.ma_pool(self.EFFECTS, method="DL")
        pm = kernel.ma_pool(self.EFFECTS, method="PM")
        reml = kernel.ma_pool(self.EFFECTS, method="REML")
        for res in (pm, reml):
            self.assertGreaterEqual(res["tau2"], 0.0)
            self.assertAlmostEqual(res["random"]["estimate"], dl["random"]["estimate"], places=6)

    def test_prediction_interval_present_for_three_or_more(self):
        res = kernel.ma_pool(self.EFFECTS + [{"y": 0.7, "se": 0.25, "label": "C"}], method="REML")
        self.assertIsNotNone(res["prediction_interval"])
        self.assertLess(res["prediction_interval"]["low"], res["prediction_interval"]["high"])

    def test_uniform_effects_have_zero_heterogeneity(self):
        res = kernel.ma_pool([
            {"y": 0.4, "se": 0.1, "label": "A"},
            {"y": 0.4, "se": 0.2, "label": "B"},
            {"y": 0.4, "se": 0.15, "label": "C"},
        ], method="REML")
        self.assertAlmostEqual(res["q"], 0.0, places=10)
        self.assertAlmostEqual(res["i2"], 0.0, places=10)
        self.assertAlmostEqual(res["tau2"], 0.0, places=10)


class ReportTests(unittest.TestCase):
    def test_heterogeneity_bands(self):
        self.assertEqual(kernel.ma_heterogeneity_label(10)["label"], "might not be important")
        self.assertEqual(kernel.ma_heterogeneity_label(40)["label"], "moderate")
        self.assertEqual(kernel.ma_heterogeneity_label(60)["label"], "substantial")
        self.assertEqual(kernel.ma_heterogeneity_label(90)["label"], "considerable")

    def test_forest_rows_include_studies_and_pooled(self):
        res = kernel.ma_pool([
            {"y": 0.5, "se": 0.2, "label": "A"},
            {"y": 1.0, "se": 0.2, "label": "B"},
            {"y": 0.2, "se": 0.3, "label": "C"},
        ], method="REML")
        rows = kernel.ma_forest_rows(res, exponentiate=False)
        self.assertEqual(len(rows), 5)
        self.assertEqual([r["type"] for r in rows], ["study", "study", "study", "random", "fixed"])

    def test_log_measure_is_exponentiated_in_rows(self):
        eff = [kernel.ma_effect_from_2x2(10, 100, 20, 100, measure="OR", label="A"),
               kernel.ma_effect_from_2x2(12, 100, 20, 100, measure="OR", label="B"),
               kernel.ma_effect_from_2x2(11, 100, 22, 100, measure="OR", label="C")]
        res = kernel.ma_pool(eff, method="REML")
        rows = kernel.ma_forest_rows(res, exponentiate=True)
        self.assertAlmostEqual(rows[0]["estimate"], math.exp(res["y"][0]), places=10)
        self.assertLess(rows[3]["estimate"], 1.0)

    def test_report_text_mentions_required_caveats(self):
        res = kernel.ma_pool([
            {"y": 0.5, "se": 0.2, "label": "A"},
            {"y": 1.0, "se": 0.2, "label": "B"},
            {"y": 0.2, "se": 0.3, "label": "C"},
        ], method="REML")
        report = kernel.ma_report(res)
        self.assertIn("Random effects", report["text"])
        self.assertIn("I^2", report["text"])
        self.assertIn("PRISMA", report["text"])


class InfluenceAndSubgroupTests(unittest.TestCase):
    def test_leave_one_out_drops_each_study_once(self):
        effects = [
            {"y": 0.5, "se": 0.2, "label": "A"},
            {"y": 1.0, "se": 0.2, "label": "B"},
            {"y": 0.2, "se": 0.3, "label": "C"},
            {"y": 0.8, "se": 0.25, "label": "D"},
        ]
        loo = kernel.ma_leave_one_out(effects, method="REML")
        self.assertEqual([row["omitted"] for row in loo], ["A", "B", "C", "D"])

    def test_subgroup_between_group_test(self):
        effects = [
            {"y": 0.1, "se": 0.1, "label": "A1"},
            {"y": 0.12, "se": 0.1, "label": "A2"},
            {"y": 1.0, "se": 0.1, "label": "B1"},
            {"y": 1.02, "se": 0.1, "label": "B2"},
        ]
        res = kernel.ma_subgroup(effects, ["A", "A", "B", "B"], method="REML")
        self.assertEqual(len(res["subgroups"]), 2)
        self.assertGreater(res["q_between"], 0.0)
        self.assertLess(res["q_between_p"], 0.001)

    def test_meta_regression_recovers_a_known_slope(self):
        effects = [
            {"y": 0.0, "se": 0.1, "label": "A"},
            {"y": 0.5, "se": 0.1, "label": "B"},
            {"y": 1.0, "se": 0.1, "label": "C"},
            {"y": 1.5, "se": 0.1, "label": "D"},
        ]
        res = kernel.ma_meta_regression(effects, [0, 1, 2, 3], method="REML")
        slope = [t for t in res["terms"] if t["term"] == "x1"][0]
        self.assertAlmostEqual(slope["beta"], 0.5, places=6)

    def test_egger_runs_and_reports_an_intercept(self):
        effects = [
            {"y": 0.5, "se": 0.05, "label": "A"},
            {"y": 0.6, "se": 0.10, "label": "B"},
            {"y": 0.4, "se": 0.20, "label": "C"},
            {"y": 0.9, "se": 0.30, "label": "D"},
        ]
        egger = kernel.ma_egger(effects)
        self.assertIn("intercept", egger)
        self.assertIn("not proof", egger["note"])


class PrismaTests(unittest.TestCase):
    def test_balanced_flow(self):
        flow = kernel.prisma_counts(
            identified_db=1000,
            identified_registers=50,
            duplicates_removed=200,
            screened=850,
            excluded_screening=700,
            fulltext_assessed=150,
            fulltext_excluded={"wrong population": 100, "wrong outcome": 30},
            included=20,
        )
        self.assertTrue(flow["balanced"])
        self.assertEqual(flow["identified_total"], 1050)
        self.assertEqual(flow["excluded_fulltext_total"], 130)

    def test_unbalanced_flow_is_flagged(self):
        flow = kernel.prisma_counts(identified_db=100, duplicates_removed=0, screened=100,
                                    excluded_screening=50, fulltext_assessed=50,
                                    fulltext_excluded={"x": 10}, included=99)
        self.assertFalse(flow["balanced"])


if __name__ == "__main__":
    unittest.main()