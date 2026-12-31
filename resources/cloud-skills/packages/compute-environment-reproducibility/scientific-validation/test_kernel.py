"""Tests for the scientific-validation kernel.

Run with: python resources/skills/scientific-validation/test_kernel.py
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kernel  # noqa: E402


class NumberTests(unittest.TestCase):
    def test_exact_match(self):
        self.assertTrue(kernel.val_number("hr", 1.85, 1.85)["ok"])

    def test_within_absolute_tolerance(self):
        self.assertTrue(kernel.val_number("mean", 12.34, 12.345, abs_tol=0.01)["ok"])

    def test_outside_tolerance_is_flagged(self):
        res = kernel.val_number("auc", 0.91, 0.81, abs_tol=0.01)
        self.assertFalse(res["ok"])
        self.assertAlmostEqual(res["difference"], 0.10, places=10)

    def test_batch_reports_failed_labels(self):
        res = kernel.val_numbers([
            {"label": "a", "manuscript": 1.0, "computed": 1.0},
            {"label": "b", "manuscript": 2.0, "computed": 3.0},
        ])
        self.assertFalse(res["ok"])
        self.assertEqual(res["failed_labels"], ["b"])


class ConfidenceIntervalTests(unittest.TestCase):
    def test_identity_scale_midpoint(self):
        self.assertTrue(kernel.val_ci_symmetry(1.0, 0.5, 1.5)["ok"])

    def test_log_scale_geometric_midpoint(self):
        # OR 2.0 with CI 1.0-4.0 is geometrically symmetric
        self.assertTrue(kernel.val_ci_symmetry(2.0, 1.0, 4.0, scale="log")["ok"])

    def test_log_scale_catches_an_arithmetic_midpoint_error(self):
        res = kernel.val_ci_symmetry(2.5, 1.0, 4.0, scale="log")
        self.assertFalse(res["ok"])

    def test_non_positive_log_inputs_are_rejected(self):
        self.assertFalse(kernel.val_ci_symmetry(0.5, -1.0, 2.0, scale="log")["ok"])

    def test_ci_excludes_null(self):
        self.assertTrue(kernel.val_ci_excludes_null(1.2, 2.0, null=1.0)["excludes_null"])
        self.assertFalse(kernel.val_ci_excludes_null(0.8, 1.2, null=1.0)["excludes_null"])


class ConsistencyTests(unittest.TestCase):
    def test_p_and_ci_agree_when_significant(self):
        self.assertTrue(kernel.val_p_vs_ci(0.01, 1.2, 2.0)["ok"])

    def test_p_and_ci_disagree_is_flagged(self):
        self.assertFalse(kernel.val_p_vs_ci(0.01, 0.8, 1.2)["ok"])

    def test_percentage_matches_part_over_total(self):
        res = kernel.val_percentage("male", 45, 100, 45.0)
        self.assertTrue(res["ok"])

    def test_percentage_mismatch_is_flagged(self):
        self.assertFalse(kernel.val_percentage("male", 45, 100, 54.0)["ok"])

    def test_percentage_sum(self):
        self.assertTrue(kernel.val_percentage_sum([45.0, 55.0])["ok"])
        self.assertFalse(kernel.val_percentage_sum([45.0, 45.0])["ok"])

    def test_zero_total_is_rejected(self):
        self.assertFalse(kernel.val_percentage("x", 1, 0, 50.0)["ok"])


class FlowTests(unittest.TestCase):
    def test_balanced_flow(self):
        res = kernel.val_flow(identified=1000, duplicates_removed=200, screened=800,
                              excluded_screening=700, assessed=100,
                              excluded_fulltext=80, included=20)
        self.assertTrue(res["ok"])

    def test_unbalanced_flow_is_flagged(self):
        res = kernel.val_flow(identified=100, duplicates_removed=0, screened=100,
                              excluded_screening=50, assessed=50,
                              excluded_fulltext=10, included=99)
        self.assertFalse(res["ok"])

    def test_summary_collects_failures(self):
        summary = kernel.val_summary([
            kernel.val_number("a", 1.0, 1.0),
            kernel.val_number("b", 1.0, 2.0),
        ])
        self.assertEqual(summary["n_failed"], 1)

    def test_checklist_covers_reproducibility(self):
        checklist = kernel.val_checklist()
        for key in ("software", "seed", "environment", "data", "figures"):
            self.assertIn(key, checklist)


if __name__ == "__main__":
    unittest.main()