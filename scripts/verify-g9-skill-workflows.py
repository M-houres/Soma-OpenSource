#!/usr/bin/env python
"""Windows-first end-to-end checks for two bundled high-value clinical Skills."""

from __future__ import annotations

import importlib.util
import json
import math
import platform
import sys
from pathlib import Path

import numpy as np
from lifelines.datasets import load_gbsg2
from scipy.stats import norm


ROOT = Path(__file__).resolve().parents[1]
SKILLS = ROOT / "resources" / "skills"


def load_module(path: Path, name: str):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load module: {path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    # Libraries loaded below print diagnostic tables. Keep stdout machine-readable so this
    # script's output can be written directly to the evidence JSON without manual cleanup.
    real_stdout = sys.stdout
    sys.stdout = sys.stderr

    power = load_module(
        SKILLS / "bio-clinical-power-sample-size" / "examples" / "power_sample_size.py",
        "g9_power_sample_size",
    )
    survival = load_module(
        SKILLS / "bio-clinical-survival-analysis" / "examples" / "survival_clinical.py",
        "g9_survival_clinical",
    )

    checks: list[dict[str, object]] = []

    def check(condition: bool, name: str, actual: object, expected: object) -> None:
        checks.append(
            {
                "name": name,
                "passed": bool(condition),
                "actual": actual,
                "expected": expected,
            }
        )

    continuous_n = power.two_sample_t_sample_size(
        mean_diff=5, sd=12, alpha=0.05, power=0.80, dropout=0.15
    )
    binary_uncorrected = power.two_proportions_sample_size(
        p1=0.40, p2=0.30, continuity_correction=False
    )
    binary_corrected = power.two_proportions_sample_size(
        p1=0.40, p2=0.30, continuity_correction=True
    )
    events, n_per_arm = power.schoenfeld_n_total(
        hr=0.65,
        expected_event_prob=0.40,
        alpha=0.025,
        power=0.90,
        one_sided=True,
    )
    ni_margin = power.ni_margin_double_discount(
        historical_effect_point=0.25,
        historical_effect_lower_ci=0.20,
        retention=0.50,
        mcid=0.15,
    )
    ni_n = power.ni_sample_size_binary(
        p_control=0.85, p_test=0.85, margin=ni_margin, alpha=0.025, power=0.80
    )
    tost_n = power.tost_sample_size(
        mu_diff=0.0, sigma=10, margin=5, alpha=0.05, power=0.80
    )
    efficiency_gain = power.stratified_efficiency_gain(r_squared=0.25)

    check(continuous_n == 108, "continuous endpoint n per arm", continuous_n, 108)
    check(
        binary_uncorrected == 356,
        "binary endpoint n per arm without continuity correction",
        binary_uncorrected,
        356,
    )
    check(
        binary_corrected == 376,
        "binary endpoint n per arm with Fleiss correction",
        binary_corrected,
        376,
    )
    check(events == 227, "Schoenfeld required events", events, 227)
    check(n_per_arm == 335, "Schoenfeld n per arm", n_per_arm, 335)
    check(math.isclose(ni_margin, 0.10), "FDA 2016 NI margin", ni_margin, 0.10)
    check(ni_n == 201, "NI sample size per arm", ni_n, 201)
    check(tost_n == 50, "TOST n per arm", tost_n, 50)
    check(
        math.isclose(efficiency_gain, 4 / 3, rel_tol=1e-12),
        "stratification efficiency gain",
        efficiency_gain,
        4 / 3,
    )

    independent_schoenfeld = math.ceil(
        (norm.ppf(0.975) + norm.ppf(0.90)) ** 2
        / (0.25 * math.log(0.65) ** 2)
    )
    independent_tost = math.ceil(
        2 * 10**2 * (norm.ppf(0.95) + norm.ppf(0.80)) ** 2 / 5**2
    )
    check(
        independent_schoenfeld == events,
        "independent Schoenfeld formula",
        independent_schoenfeld,
        events,
    )
    check(
        independent_tost == tost_n,
        "independent TOST formula",
        independent_tost,
        tost_n,
    )

    gbsg2 = load_gbsg2()
    adtte = gbsg2.rename(columns={"time": "AVAL"}).assign(CNSR=1 - gbsg2["cens"])
    converted = survival.adtte_to_lifelines(adtte)
    converted["treatment"] = (converted["horTh"] == "yes").astype(int)
    converted["arm"] = converted["horTh"]

    cph, ph_test = survival.cox_with_ph_check(
        converted,
        covariates="treatment + age + tsize + pnodes + C(tgrade)",
    )
    treatment_hr = float(np.exp(cph.params_["treatment"]))
    treatment_ci = np.exp(cph.confidence_intervals_.loc["treatment"]).astype(float).tolist()
    ph_pvalues = ph_test.summary["p"].astype(float).to_dict()
    rmst_by_arm, rmst_difference = survival.rmst_difference(converted, tau=1825)
    logrank = survival.weighted_logrank_for_npa(converted, weightings="peto")

    check(len(converted) == 686, "GBSG2 subject count", len(converted), 686)
    check(
        int(converted["event"].sum()) == 299,
        "GBSG2 event count",
        int(converted["event"].sum()),
        299,
    )
    check(
        np.isfinite(treatment_hr) and treatment_hr > 0,
        "adjusted hormone-therapy hazard ratio is finite",
        treatment_hr,
        "> 0",
    )
    check(
        len(treatment_ci) == 2 and all(np.isfinite(value) for value in treatment_ci),
        "hormone-therapy hazard ratio CI is finite",
        treatment_ci,
        "two finite bounds",
    )
    check(
        all(np.isfinite(value) for value in ph_pvalues.values()),
        "proportional-hazards diagnostics are finite",
        ph_pvalues,
        "all finite",
    )
    check(
        len(rmst_by_arm) == 2 and np.isfinite(rmst_difference),
        "RMST difference is finite",
        rmst_difference,
        "finite",
    )
    check(
        np.isfinite(float(logrank.test_statistic))
        and 0 <= float(logrank.p_value) <= 1,
        "weighted log-rank result is valid",
        {"statistic": float(logrank.test_statistic), "p": float(logrank.p_value)},
        "finite statistic and p in [0,1]",
    )

    failed = [item for item in checks if not item["passed"]]
    result = {
        "status": "passed" if not failed else "failed",
        "python": platform.python_version(),
        "operatingSystem": platform.platform(),
        "skills": {
            "bio-clinical-power-sample-size": {
                "verification": "deterministic formula checks",
                "cases": checks[:11],
            },
            "bio-clinical-survival-analysis": {
                "dataset": "lifelines.datasets.load_gbsg2",
                "subjects": len(converted),
                "events": int(converted["event"].sum()),
                "adjustedTreatmentHR": treatment_hr,
                "adjustedTreatmentCI95": treatment_ci,
                "proportionalHazardsPValues": ph_pvalues,
                "rmstTauDays": 1825,
                "rmstByArm": {str(key): float(value) for key, value in rmst_by_arm.items()},
                "rmstDifference": float(rmst_difference),
                "petoLogRank": {
                    "statistic": float(logrank.test_statistic),
                    "pValue": float(logrank.p_value),
                },
            },
        },
        "checks": checks,
        "boundaries": [
            "GBSG2 is a real public clinical dataset distributed with lifelines; this run verifies software execution and result plausibility, not a new clinical finding.",
            "The power calculations use deterministic design assumptions and should not be treated as a substitute for a pre-specified SAP or regulatory validation.",
        ],
    }
    sys.stdout = real_stdout
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())
