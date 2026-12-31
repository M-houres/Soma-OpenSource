"""Scientific validation helpers for MedResearch Desktop.

Registered-helper contract: no module-level imports.

These helpers check the *consistency* of a manuscript against the numbers an analysis produced.
They cannot decide whether an analysis was right; they catch the class of errors that survive to
submission because a number was copied by hand or a table was built in a different run: a point
estimate that does not sit inside its own confidence interval, a p-value that contradicts its
interval, percentages that do not add to 100, a flow diagram that does not balance.

Implemented here:
  * value comparison with an explicit absolute and relative tolerance
  * confidence-interval symmetry (identity scale) and geometric symmetry (log scale)
  * p-value vs confidence-interval consistency
  * percentage and proportion arithmetic checks
  * a participant-flow balance check
  * a reproducibility/validation checklist to attach to a submission
"""


def _close(manuscript, computed, abs_tol, rel_tol):
    diff = abs(float(manuscript) - float(computed))
    scale = max(abs(float(computed)), 1e-12)
    return diff <= abs_tol or diff / scale <= rel_tol, diff


def val_number(label, manuscript, computed, abs_tol=0.01, rel_tol=0.001):
    """Compare one manuscript value against the computed value, with tolerances."""
    ok, diff = _close(manuscript, computed, abs_tol, rel_tol)
    return {
        "label": label,
        "manuscript": float(manuscript),
        "computed": float(computed),
        "difference": diff,
        "ok": ok,
        "abs_tol": abs_tol,
        "rel_tol": rel_tol,
    }


def val_numbers(pairs, abs_tol=0.01, rel_tol=0.001):
    """Compare a batch of {label, manuscript, computed} pairs and summarise the failures."""
    findings = []
    for p in pairs:
        findings.append(val_number(p.get("label", "value"), p["manuscript"], p["computed"],
                                   p.get("abs_tol", abs_tol), p.get("rel_tol", rel_tol)))
    failures = [f for f in findings if not f["ok"]]
    return {
        "findings": findings,
        "n": len(findings),
        "n_failed": len(failures),
        "ok": not failures,
        "failed_labels": [f["label"] for f in failures],
    }


def val_ci_symmetry(estimate, ci_low, ci_high, scale="identity", abs_tol=0.01, rel_tol=0.005):
    """Check a point estimate against its confidence interval.

    On the identity scale the estimate should sit at the midpoint of the interval; on the log
    scale (odds ratios, risk ratios, hazard ratios) it should sit at the geometric midpoint.
    """
    import math

    scale = str(scale).lower()
    if scale == "log":
        if ci_low <= 0 or ci_high <= 0 or estimate <= 0:
            return {"ok": False, "reason": "log-scale inputs must be positive"}
        midpoint = math.sqrt(float(ci_low) * float(ci_high))
    elif scale == "identity":
        midpoint = (float(ci_low) + float(ci_high)) / 2.0
    else:
        raise ValueError("scale must be 'identity' or 'log'")
    ok, diff = _close(estimate, midpoint, abs_tol, rel_tol)
    return {
        "scale": scale,
        "estimate": float(estimate),
        "ci_low": float(ci_low),
        "ci_high": float(ci_high),
        "expected_midpoint": midpoint,
        "difference": diff,
        "ok": ok,
    }


def val_ci_excludes_null(ci_low, ci_high, null=1.0):
    """Whether a confidence interval excludes the null value."""
    lo = float(ci_low)
    hi = float(ci_high)
    null = float(null)
    return {"ci_low": lo, "ci_high": hi, "null": null,
            "excludes_null": (lo > null) or (hi < null)}


def val_p_vs_ci(p_value, ci_low, ci_high, null=1.0, alpha=0.05):
    """Flag a manuscript whose p-value and confidence interval tell different stories."""
    excludes = val_ci_excludes_null(ci_low, ci_high, null)["excludes_null"]
    significant = float(p_value) < float(alpha)
    return {
        "p": float(p_value),
        "alpha": alpha,
        "ci_excludes_null": excludes,
        "p_significant": significant,
        "ok": excludes == significant,
        "note": "a p-value below alpha must agree with a confidence interval that excludes the null",
    }


def val_percentage(label, part, total, reported, decimals=1, abs_tol=0.05):
    """Check a reported percentage against part/total."""
    import math

    if float(total) == 0:
        return {"label": label, "ok": False, "reason": "total is zero"}
    computed = float(part) / float(total) * 100.0
    rounded = round(computed, int(decimals))
    ok = abs(float(reported) - rounded) <= abs_tol
    return {
        "label": label,
        "part": float(part),
        "total": float(total),
        "computed_percent": computed,
        "computed_percent_rounded": rounded,
        "reported": float(reported),
        "ok": ok,
    }


def val_percentage_sum(parts, reported_total=100.0, abs_tol=0.5):
    """Check that a set of reported percentages sums to 100 (within a rounding tolerance)."""
    total = float(sum(parts))
    return {
        "sum": total,
        "reported_total": float(reported_total),
        "difference": abs(total - float(reported_total)),
        "ok": abs(total - float(reported_total)) <= abs_tol,
        "note": "a table that does not sum to 100 has either a rounding choice or a missing category",
    }


def val_flow(identified=0, duplicates_removed=0, screened=0, excluded_screening=0,
             assessed=0, excluded_fulltext=0, included=0):
    """Check that a participant-flow diagram balances at every stage."""
    expected_screened = int(identified) - int(duplicates_removed)
    expected_assessed = int(screened) - int(excluded_screening)
    expected_included = int(assessed) - int(excluded_fulltext)
    checks = [
        {"stage": "screened", "expected": expected_screened, "actual": int(screened),
         "ok": int(screened) == expected_screened},
        {"stage": "assessed", "expected": expected_assessed, "actual": int(assessed),
         "ok": int(assessed) == expected_assessed},
        {"stage": "included", "expected": expected_included, "actual": int(included),
         "ok": int(included) == expected_included},
    ]
    return {"checks": checks, "ok": all(c["ok"] for c in checks)}


def val_summary(findings):
    """Summarise a mixed list of validation results that each expose an 'ok' key."""
    results = list(findings)
    failed = [f for f in results if not f.get("ok", True)]
    return {"n": len(results), "n_failed": len(failed), "ok": not failed,
            "failed": failed}


def val_checklist():
    """The consistency and reproducibility checks a submission must pass."""
    return {
        "numbers": "every effect estimate, CI and p-value in the abstract appears identically in the body",
        "sample_sizes": "the N in the abstract equals the N in the flow diagram equals the N in Table 1",
        "percentages": "each categorical table sums to 100 (or states why it does not)",
        "p_vs_ci": "every p-value agrees with whether its confidence interval excludes the null",
        "units": "units and decimal places are consistent between tables, figures and text",
        "software": "analysis software and version recorded for every model",
        "data": "data availability statement matches what can actually be shared",
        "seed": "any random procedure records its seed and can be re-run to the same result",
        "environment": "the analysis environment can be reconstructed from the recorded versions",
        "figures": "figures are generated by code, not drawn by hand, and match the analysis output",
    }