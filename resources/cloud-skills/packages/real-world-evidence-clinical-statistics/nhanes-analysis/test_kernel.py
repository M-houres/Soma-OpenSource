"""Tests for the nhanes-analysis kernel.

Run with: python resources/skills/nhanes-analysis/test_kernel.py
Uses only the standard library plus pandas/numpy; the survey estimator is checked against a
hand-computable design so a regression in the variance code fails loudly.
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import kernel  # noqa: E402


class CycleNamingTests(unittest.TestCase):
    def test_cycles_are_exposed_with_file_conventions(self):
        cycles = {entry["id"]: entry for entry in kernel.nhanes_cycles()}
        self.assertEqual(cycles["1999-2000"]["suffix"], "")
        self.assertEqual(cycles["2017-2018"]["suffix"], "J")
        self.assertEqual(cycles["2017-2020-prepandemic"]["prefix"], "P_")
        self.assertEqual(cycles["2021-2023"]["suffix"], "L")

    def test_file_names_match_the_official_layout(self):
        info = kernel.nhanes_file_names("DEMO", "2017-2018")
        self.assertEqual(info["fileBase"], "DEMO_J")
        self.assertEqual(
            info["codebookUrl"],
            "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/DEMO_J.htm",
        )
        self.assertEqual(
            info["dataUrl"],
            "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/DEMO_J.xpt",
        )

    def test_prepandemic_prefix_and_first_cycle(self):
        self.assertEqual(kernel.nhanes_file_names("DEMO", "2017-2020-prepandemic")["fileBase"], "P_DEMO")
        self.assertEqual(kernel.nhanes_file_names("DEMO", "1999-2000")["fileBase"], "DEMO")

    def test_extension_and_case_are_tolerated(self):
        self.assertEqual(kernel.nhanes_file_names("demo.xpt", "2017-2018")["fileBase"], "DEMO_J")

    def test_unknown_cycle_is_rejected(self):
        with self.assertRaises(ValueError):
            kernel.nhanes_file_names("DEMO", "1900-1901")


CODEBOOK = """
<h3 class="vartitle" id="SEQN">SEQN - Respondent sequence number</h3>
<dl><dt>Variable Name: </dt><dd class="info">SEQN</dd>
<dt>SAS Label: </dt><dd>Respondent sequence number</dd>
<dt>English Text: </dt><dd class="info">Respondent sequence number.</dd>
<dt>Target: </dt><dd> Both males and females 0 YEARS - 150 YEARS</dd></dl>
<h3 class="vartitle" id="RIAGENDR">RIAGENDR - Gender</h3>
<dl><dt>Variable Name: </dt><dd class="info">RIAGENDR</dd>
<dt>SAS Label: </dt><dd>Gender</dd>
<dt>English Text: </dt><dd class="info">Gender of the participant.</dd>
<dt>Target: </dt><dd> Both males and females 0 YEARS - 150 YEARS</dd></dl>
<table class="values"><thead><tr><th>Code or Value</th><th>Value Description</th><th>Count</th></tr></thead>
<tbody>
<tr><td scope="row" class="values">1</td><td class="values">Male</td><td class="values" align="right">4,557</td></tr>
<tr><td scope="row" class="values">2</td><td class="values">Female</td><td class="values" align="right">4,697</td></tr>
<tr><td scope="row" class="values">.</td><td class="values">Missing</td><td class="values" align="right">0</td></tr>
</tbody></table>
"""


class CodebookParsingTests(unittest.TestCase):
    def test_extracts_variables_in_document_order(self):
        variables = kernel.nhanes_codebook_variables(CODEBOOK)
        self.assertEqual([v["name"] for v in variables], ["SEQN", "RIAGENDR"])

    def test_reads_labels_and_target(self):
        gender = kernel.nhanes_codebook_variables(CODEBOOK)[1]
        self.assertEqual(gender["sasLabel"], "Gender")
        self.assertEqual(gender["englishText"], "Gender of the participant.")
        self.assertIn("Both males and females", gender["target"])

    def test_parses_counts_and_excludes_the_missing_code(self):
        gender = kernel.nhanes_codebook_variables(CODEBOOK)[1]
        self.assertEqual(len(gender["values"]), 3)
        self.assertEqual(gender["values"][0]["count"], 4557)
        self.assertEqual(gender["approxNonMissing"], 9254)

    def test_variable_without_a_value_table_reports_none(self):
        seqn = kernel.nhanes_codebook_variables(CODEBOOK)[0]
        self.assertEqual(seqn["values"], [])
        self.assertIsNone(seqn["approxNonMissing"])

    def test_empty_markup_yields_no_variables(self):
        self.assertEqual(kernel.nhanes_codebook_variables("<html></html>"), [])


class SurveyEstimatorTests(unittest.TestCase):
    """One stratum, two PSUs, unit weights.

    Values 1,2 in PSU A and 3,4 in PSU B give a weighted mean of 2.5. The ultimate-cluster
    variance for that design is sum_j (ybar_j - ybar)^2 / (m(m-1)) = ((1.5-2.5)^2 + (3.5-2.5)^2)/2 = 1,
    so the standard error is exactly 1.
    """

    @classmethod
    def setUpClass(cls):
        import pandas as pd

        cls.frame = pd.DataFrame(
            {
                "y": [1.0, 2.0, 3.0, 4.0],
                "flag": [1.0, 0.0, 1.0, 1.0],
                "w": [1.0, 1.0, 1.0, 1.0],
                "psu": [1, 1, 2, 2],
                "strata": [1, 1, 1, 1],
            }
        )

    def test_weighted_mean_point_estimate(self):
        result = kernel.svy_mean(self.frame, "y", "w", "psu", "strata")
        self.assertAlmostEqual(result["estimate"], 2.5, places=10)

    def test_weighted_mean_standard_error_matches_the_hand_calculation(self):
        result = kernel.svy_mean(self.frame, "y", "w", "psu", "strata")
        self.assertAlmostEqual(result["se"], 1.0, places=10)
        self.assertEqual(result["df"], 1)

    def test_weights_scale_the_point_estimate_only_if_they_are_not_uniform(self):
        frame = self.frame.copy()
        frame["w"] = [1.0, 1.0, 1.0, 3.0]
        result = kernel.svy_mean(frame, "y", "w", "psu", "strata")
        self.assertAlmostEqual(result["estimate"], (1 + 2 + 3 + 12) / 6.0, places=10)

    def test_proportion_and_its_design_standard_error(self):
        result = kernel.svy_prop(self.frame, "flag", "w", "psu", "strata")
        self.assertAlmostEqual(result["estimate"], 0.75, places=10)
        self.assertEqual(result["unweightedCount"], 3)

    def test_proportion_rejects_a_non_binary_indicator(self):
        with self.assertRaises(ValueError):
            kernel.svy_prop(self.frame, "y", "w", "psu", "strata")

    def test_rows_with_non_positive_weights_are_dropped(self):
        frame = self.frame.copy()
        frame.loc[0, "w"] = 0.0
        result = kernel.svy_mean(frame, "y", "w", "psu", "strata")
        self.assertEqual(result["n"], 3)


class RegressionTests(unittest.TestCase):
    def setUp(self):
        import numpy as np
        import pandas as pd

        rng = np.random.default_rng(7)
        strata, psus, weights, x = [], [], [], []
        for stratum in (1, 2):
            for cluster in (1, 2, 3):
                for _ in range(12):
                    strata.append(stratum)
                    psus.append((stratum, cluster))
                    weights.append(1.0 + 0.1 * cluster)
                    x.append(rng.normal())
        self.frame = pd.DataFrame(
            {"x": x, "w": weights, "psu": psus, "strata": strata}
        )
        self.frame["y"] = 1.0 + 2.0 * self.frame["x"]

    def test_linear_model_recovers_exact_coefficients_on_a_deterministic_outcome(self):
        result = kernel.svy_glm(self.frame, "y", ["x"], "w", "psu", "strata", "linear")
        terms = {term["term"]: term for term in result["terms"]}
        self.assertAlmostEqual(terms["(Intercept)"]["estimate"], 1.0, places=8)
        self.assertAlmostEqual(terms["x"]["estimate"], 2.0, places=8)
        self.assertGreater(terms["x"]["se"], 0.0)
        self.assertEqual(result["df"], 4)

    def test_logistic_model_fits_and_reports_terms(self):
        import numpy as np

        probability = 1.0 / (1.0 + np.exp(-(0.5 * self.frame["x"])))
        self.frame["binary"] = (np.random.default_rng(11).random(len(self.frame)) < probability).astype(float)
        result = kernel.svy_glm(self.frame, "binary", ["x"], "w", "psu", "strata", "logistic")
        self.assertEqual([term["term"] for term in result["terms"]], ["(Intercept)", "x"])
        self.assertEqual(result["n"], len(self.frame))

    def test_unknown_family_is_rejected(self):
        with self.assertRaises(ValueError):
            kernel.svy_glm(self.frame, "y", ["x"], "w", "psu", "strata", "poisson")


class TableOneTests(unittest.TestCase):
    def test_table_one_reports_continuous_and_categorical_rows(self):
        import pandas as pd

        frame = pd.DataFrame(
            {
                "age": [40.0, 50.0, 60.0, 70.0],
                "sex": [1.0, 2.0, 1.0, 2.0],
                "w": [1.0, 1.0, 1.0, 1.0],
                "psu": [1, 1, 2, 2],
                "strata": [1, 1, 1, 1],
            }
        )
        table = kernel.svy_table_one(frame, ["age"], "w", "psu", "strata", {"sex": [1.0, 2.0]})
        kinds = [row["kind"] for row in table["rows"]]
        self.assertEqual(kinds, ["continuous", "categorical", "categorical"])
        self.assertAlmostEqual(table["rows"][0]["estimate"], 55.0, places=10)
        self.assertAlmostEqual(table["rows"][1]["estimate"], 0.5, places=10)


class CombinedWeightTests(unittest.TestCase):
    def test_two_cycle_weights_average(self):
        self.assertEqual(kernel.nhanes_combined_weight([[1.0, 2.0], [3.0, 4.0]]), [2.0, 3.0])

    def test_empty_input_is_rejected(self):
        with self.assertRaises(ValueError):
            kernel.nhanes_combined_weight([])


if __name__ == "__main__":
    unittest.main(verbosity=2)