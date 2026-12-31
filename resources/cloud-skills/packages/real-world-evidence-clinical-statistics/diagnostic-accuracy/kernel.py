"""Diagnostic test accuracy helpers for MedResearch Desktop.

Registered-helper contract: no module-level imports. All numpy/scipy imports happen inside
function bodies.

Implemented here:
  * the 2x2 accuracy panel: sensitivity, specificity, likelihood ratios, DOR, predictive values
  * random-effects pooling of sensitivity and specificity on the logit scale
  * a Moses-Littenberg summary ROC curve with an area under the curve
  * a continuous-score AUC for a single study
  * a STARD reporting checklist

Pooling sensitivity and specificity separately is the simplest summary and is what most reviews
report; it ignores the correlation between the two and therefore understates the confidence
around the pair. State which method was used. A coupled (bivariate/HSROC) model is the fuller
answer this kernel does not fit.
"""


def _logit(p, eps=1e-6):
    import numpy as np

    p = np.clip(np.asarray(p, dtype=float), eps, 1.0 - eps)
    return np.log(p / (1.0 - p))


def _expit(x):
    import numpy as np

    return 1.0 / (1.0 + np.exp(-np.asarray(x, dtype=float)))


def dx_pair(tp, fp, fn, tn):
    """Accuracy panel for a single 2x2 table."""
    import math

    tp, fp, fn, tn = float(tp), float(fp), float(fn), float(tn)
    n = tp + fp + fn + tn
    if n <= 0:
        raise ValueError("the 2x2 table is empty")
    sens = tp / (tp + fn) if (tp + fn) else float("nan")
    spec = tn / (tn + fp) if (tn + fp) else float("nan")
    lr_pos = sens / (1 - spec) if spec < 1 else float("inf")
    lr_neg = (1 - sens) / spec if spec > 0 else float("inf")
    dor = (tp * tn) / (fp * fn) if fp > 0 and fn > 0 else float("inf")
    return {
        "n": n,
        "prevalence": (tp + fn) / n,
        "sensitivity": sens,
        "specificity": spec,
        "ppv": tp / (tp + fp) if (tp + fp) else float("nan"),
        "npv": tn / (tn + fn) if (tn + fn) else float("nan"),
        "lr_positive": lr_pos,
        "lr_negative": lr_neg,
        "diagnostic_odds_ratio": dor,
        "youden_index": sens + spec - 1.0,
        "accuracy": (tp + tn) / n,
        "se_logit_sens": math.sqrt(1.0 / tp + 1.0 / fn) if tp > 0 and fn > 0 else float("inf"),
        "se_logit_spec": math.sqrt(1.0 / tn + 1.0 / fp) if tn > 0 and fp > 0 else float("inf"),
    }


def _pool_logit(estimates, variances, method="DL"):
    """Random-effects pooling of logit-transformed proportions (DL or fixed)."""
    import numpy as np

    y = _logit(estimates)
    v = np.asarray(variances, dtype=float)
    keep = np.isfinite(y) & np.isfinite(v) & (v > 0)
    y = y[keep]
    v = v[keep]
    if y.size == 0:
        return {"estimate_logit": float("nan"), "se_logit": float("nan"),
                "tau2": float("nan"), "k": 0, "i2": float("nan")}
    w = 1.0 / v
    theta_fe = float((w * y).sum() / w.sum())
    q = float((w * (y - theta_fe) ** 2).sum())
    df = y.size - 1
    if method == "fixed" or df <= 0:
        tau2 = 0.0
    else:
        c = float(w.sum() - (w ** 2).sum() / w.sum())
        tau2 = max(0.0, (q - df) / c) if c > 0 else 0.0
    w_star = 1.0 / (v + tau2)
    est = float((w_star * y).sum() / w_star.sum())
    se = float((1.0 / w_star.sum()) ** 0.5)
    i2 = 0.0 if q <= 0 else max(0.0, (q - df) / q) * 100.0
    return {"estimate_logit": est, "se_logit": se, "tau2": tau2, "k": int(y.size), "i2": i2,
            "q": q, "q_df": df}


def dx_pool(studies, method="DL", ci=0.95):
    """Pool sensitivity and specificity across 2x2 tables with a random-effects model."""
    import numpy as np
    from scipy import stats

    if not studies:
        raise ValueError("at least one 2x2 study is required")
    z = float(stats.norm.ppf(1 - (1 - ci) / 2.0))
    sens, sens_var, spec, spec_var = [], [], [], []
    for s in studies:
        panel = dx_pair(s.get("tp", 0), s.get("fp", 0), s.get("fn", 0), s.get("tn", 0))
        sens.append(panel["sensitivity"])
        sens_var.append(panel["se_logit_sens"] ** 2)
        spec.append(panel["specificity"])
        spec_var.append(panel["se_logit_spec"] ** 2)
    pooled_sens = _pool_logit(sens, sens_var, method)
    pooled_spec = _pool_logit(spec, spec_var, method)
    sens_est = float(_expit(pooled_sens["estimate_logit"]))
    spec_est = float(_expit(pooled_spec["estimate_logit"]))
    sens_lo = float(_expit(pooled_sens["estimate_logit"] - z * pooled_sens["se_logit"]))
    sens_hi = float(_expit(pooled_sens["estimate_logit"] + z * pooled_sens["se_logit"]))
    spec_lo = float(_expit(pooled_spec["estimate_logit"] - z * pooled_spec["se_logit"]))
    spec_hi = float(_expit(pooled_spec["estimate_logit"] + z * pooled_spec["se_logit"]))
    lr_pos = sens_est / (1 - spec_est) if spec_est < 1 else float("inf")
    lr_neg = (1 - sens_est) / spec_est if spec_est > 0 else float("inf")
    return {
        "k": len(studies),
        "method": method,
        "sensitivity": sens_est, "sensitivity_ci_low": sens_lo, "sensitivity_ci_high": sens_hi,
        "specificity": spec_est, "specificity_ci_low": spec_lo, "specificity_ci_high": spec_hi,
        "lr_positive": lr_pos,
        "lr_negative": lr_neg,
        "dor": lr_pos / lr_neg if lr_neg > 0 else float("inf"),
        "tau2_sensitivity": pooled_sens["tau2"],
        "tau2_specificity": pooled_spec["tau2"],
        "i2_sensitivity": pooled_sens["i2"],
        "i2_specificity": pooled_spec["i2"],
        "note": "separate pooling ignores the sens/spec correlation; a bivariate or HSROC model is the fuller analysis",
    }


def dx_sroc_moses(studies, points=101):
    """Moses-Littenberg summary ROC curve, its AUC, and the fitted asymmetry parameter."""
    import numpy as np

    d_vals, s_vals, w_vals = [], [], []
    for s in studies:
        panel = dx_pair(s.get("tp", 0), s.get("fp", 0), s.get("fn", 0), s.get("tn", 0))
        tpr = panel["sensitivity"]
        fpr = 1.0 - panel["specificity"]
        if not (0 < tpr < 1 and 0 < fpr < 1):
            continue
        lt, lf = float(_logit([tpr])[0]), float(_logit([fpr])[0])
        # Moses-Littenberg: D = logit(TPR) - logit(FPR); S = logit(TPR) + logit(FPR).
        d_vals.append(lt - lf)
        s_vals.append(lt + lf)
        var_d = (1.0 / s.get("tp", 0) + 1.0 / s.get("fn", 0) + 1.0 / s.get("fp", 0) + 1.0 / s.get("tn", 0))
        w_vals.append(1.0 / var_d)
    if len(d_vals) < 2:
        raise ValueError("the SROC curve needs at least two studies with a non-degenerate 2x2 table")
    d = np.asarray(d_vals)
    sv = np.asarray(s_vals)
    w = np.asarray(w_vals)
    spread = float(sv.max() - sv.min())
    if spread < 1e-9:
        # Every study sits at the same threshold (S has no variation), so the slope is not
        # identifiable. Fall back to a symmetric curve through the weighted mean of D.
        a = float((w * d).sum() / w.sum())
        b = 0.0
    else:
        design = np.column_stack([np.ones(d.size), sv])
        xtwx = design.T @ (w[:, None] * design)
        xtwy = design.T @ (w * d)
        beta = np.linalg.lstsq(xtwx, xtwy, rcond=None)[0]
        a, b = float(beta[0]), float(beta[1])
    fpr_grid = np.linspace(1e-4, 1 - 1e-4, int(points))
    lf = _logit(fpr_grid)
    # D = logit(TPR) - logit(FPR) and S = logit(TPR) + logit(FPR), with D = a + b*S.
    # Substituting gives logit(TPR)*(1 - b) = a + logit(FPR)*(1 + b).
    denom = 1.0 - b
    if abs(denom) < 1e-9:
        lt = lf + a
    else:
        lt = (a + lf * (1.0 + b)) / denom
    tpr_grid = _expit(lt)
    order = np.argsort(fpr_grid)
    x = fpr_grid[order]
    yv = tpr_grid[order]
    auc = float(np.sum((yv[1:] + yv[:-1]) / 2.0 * np.diff(x)))
    return {
        "a": a,
        "b": b,
        "k": len(d_vals),
        "auc": auc,
        "asymmetry": b,
        "cue": "b near 0 means the curve is symmetric; a non-zero b allows accuracy to vary with threshold",
        "note": "an AUC from a summary ROC curve is not the same quantity as a single-study ROC AUC",
    }


def dx_roc_auc(y, score):
    """AUC of a continuous diagnostic score against a binary reference standard."""
    import numpy as np
    from sklearn.metrics import roc_auc_score, roc_curve

    y = np.asarray(y, dtype=float)
    score = np.asarray(score, dtype=float)
    if len(np.unique(y)) < 2:
        raise ValueError("both reference-standard classes must be present")
    fpr, tpr, thresholds = roc_curve(y, score)
    return {
        "auc": float(roc_auc_score(y, score)),
        "roc": {"fpr": fpr.tolist(), "tpr": tpr.tolist(), "thresholds": thresholds.tolist()},
    }


def dx_stard_checklist():
    """STARD 2015 reporting items for a diagnostic accuracy study."""
    return {
        "participants": "eligibility, recruitment, sampling, setting, dates",
        "test": "index test, its execution, thresholds (prespecified), blinding",
        "reference_standard": "definition, execution, blinding, rationale",
        "flow": "numbers through the study, uninterpretable results, missing results",
        "estimates": "sensitivity and specificity with 95% CIs, cross-tabulation where feasible",
        "indeterminate": "how uninterpretable index-test results were handled",
        "variability": "subgroup/spectrum effects and how they were examined",
        "registration": "protocol registration and funding",
    }