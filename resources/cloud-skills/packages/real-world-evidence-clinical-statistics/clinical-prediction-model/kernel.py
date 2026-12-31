"""Clinical prediction model helpers for MedResearch Desktop.

Registered-helper contract: no module-level imports. numpy/scipy/sklearn/statsmodels imports are
performed inside function bodies only.

Implemented here:
  * logistic development with an odds-ratio table (statsmodels Logit for inference)
  * discrimination: ROC AUC, the Youden cut, sensitivity/specificity at any threshold
  * calibration: Hosmer-Lemeshow, calibration slope and intercept, calibration-at-large
  * clinical utility: decision-curve net benefit against treat-all / treat-none
  * nomogram point scaling from the fitted coefficients
  * optimism-corrected AUC by bootstrap (Harrell's method)
  * a TRIPOD reporting checklist to attach to any model that is written up

A prediction model is not a validation study. Development numbers (apparent AUC, apparent
calibration) are optimistic; the corrected numbers are the ones worth quoting. External
validation on a separate sample is a different, stronger claim this kernel does not make for
you.
"""


def _logit(p, eps=1e-6):
    import numpy as np

    p = np.clip(np.asarray(p, dtype=float), eps, 1.0 - eps)
    return np.log(p / (1.0 - p))


def pred_roc(y, probability):
    """ROC AUC, the Youden-optimal threshold and its operating characteristics."""
    import numpy as np
    from sklearn.metrics import roc_auc_score, roc_curve

    y = np.asarray(y, dtype=float)
    p = np.asarray(probability, dtype=float)
    if y.size != p.size:
        raise ValueError("y and probability must have the same length")
    if len(np.unique(y)) < 2:
        raise ValueError("ROC needs both outcome classes present")
    fpr, tpr, thresholds = roc_curve(y, p)
    auc = float(roc_auc_score(y, p))
    youden = tpr - fpr
    best = int(np.argmax(youden))
    thr = float(thresholds[best])
    tp = float(((p >= thr) & (y == 1)).sum())
    fp = float(((p >= thr) & (y == 0)).sum())
    fn = float(((p < thr) & (y == 1)).sum())
    tn = float(((p < thr) & (y == 0)).sum())
    sens = tp / (tp + fn) if (tp + fn) else float("nan")
    spec = tn / (tn + fp) if (tn + fp) else float("nan")
    ppv = tp / (tp + fp) if (tp + fp) else float("nan")
    npv = tn / (tn + fn) if (tn + fn) else float("nan")
    return {
        "auc": auc,
        "youden_threshold": thr,
        "sensitivity": sens,
        "specificity": spec,
        "ppv": ppv,
        "npv": npv,
        "youden_index": float(youden[best]),
        "roc": {"fpr": fpr.tolist(), "tpr": tpr.tolist()},
    }


def pred_threshold_metrics(y, probability, threshold):
    """Sensitivity, specificity, PPV, NPV and likelihood ratios at a fixed threshold."""
    import numpy as np

    y = np.asarray(y, dtype=float)
    p = np.asarray(probability, dtype=float)
    tp = float(((p >= threshold) & (y == 1)).sum())
    fp = float(((p >= threshold) & (y == 0)).sum())
    fn = float(((p < threshold) & (y == 1)).sum())
    tn = float(((p < threshold) & (y == 0)).sum())
    sens = tp / (tp + fn) if (tp + fn) else float("nan")
    spec = tn / (tn + fp) if (tn + fp) else float("nan")
    lr_pos = sens / (1 - spec) if spec < 1 else float("inf")
    lr_neg = (1 - sens) / spec if spec > 0 else float("inf")
    return {
        "threshold": float(threshold),
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "sensitivity": sens,
        "specificity": spec,
        "ppv": tp / (tp + fp) if (tp + fp) else float("nan"),
        "npv": tn / (tn + fn) if (tn + fn) else float("nan"),
        "lr_positive": lr_pos,
        "lr_negative": lr_neg,
    }


def pred_calibration(y, probability, n_bins=10):
    """Hosmer-Lemeshow test plus calibration slope and intercept."""
    import numpy as np
    from scipy import stats
    from statsmodels.api import Logit, add_constant

    y = np.asarray(y, dtype=float)
    p = np.asarray(probability, dtype=float)
    order = np.argsort(p)
    y = y[order]
    p = p[order]
    fold = np.array_split(np.arange(len(p)), int(n_bins))
    chi2 = 0.0
    bins = []
    for idx in fold:
        if idx.size == 0:
            continue
        n_g = float(idx.size)
        obs = float(y[idx].sum())
        exp = float(p[idx].sum())
        pbar = exp / n_g
        var = n_g * pbar * (1.0 - pbar)
        if var > 0:
            chi2 += (obs - exp) ** 2 / var
        bins.append({"n": int(n_g), "observed": obs, "expected": exp,
                     "observed_rate": obs / n_g, "expected_rate": pbar})
    df = max(1, len(bins) - 2)
    lp = _logit(p)
    slope = intercept = float("nan")
    try:
        fit = Logit(y, add_constant(lp)).fit(disp=False)
        intercept = float(fit.params[0])
        slope = float(fit.params[1])
    except Exception:
        pass
    return {
        "hosmer_lemeshow_chi2": chi2,
        "hosmer_lemeshow_df": df,
        "hosmer_lemeshow_p": float(stats.chi2.sf(chi2, df)),
        "calibration_slope": slope,
        "calibration_intercept": intercept,
        "bins": bins,
        "note": "slope < 1 means predictions are too extreme; intercept != 0 means systematic over/under-prediction",
    }


def pred_brier(y, probability):
    """Brier score and a rough decomposition reference (lower is better)."""
    import numpy as np

    y = np.asarray(y, dtype=float)
    p = np.asarray(probability, dtype=float)
    return {"brier": float(((p - y) ** 2).mean()), "n": int(y.size)}


def pred_dca(y, probability, thresholds=None):
    """Decision-curve net benefit vs treat-all and treat-none."""
    import numpy as np

    y = np.asarray(y, dtype=float)
    p = np.asarray(probability, dtype=float)
    n = float(y.size)
    prevalence = float(y.mean())
    if thresholds is None:
        thresholds = np.round(np.arange(0.01, 0.99, 0.01), 4)
    rows = []
    for pt in np.asarray(thresholds, dtype=float):
        if pt <= 0 or pt >= 1:
            continue
        w = pt / (1.0 - pt)
        tp = float(((p >= pt) & (y == 1)).sum())
        fp = float(((p >= pt) & (y == 0)).sum())
        nb_model = tp / n - fp / n * w
        nb_all = prevalence - (1.0 - prevalence) * w
        rows.append({
            "threshold": float(pt),
            "net_benefit_model": nb_model,
            "net_benefit_treat_all": nb_all,
            "net_benefit_treat_none": 0.0,
            "standardized_net_benefit": nb_model / prevalence if prevalence > 0 else float("nan"),
        })
    return {
        "prevalence": prevalence,
        "rows": rows,
        "note": "the model is clinically useful where net_benefit_model exceeds both treat-all and treat-none",
    }


def pred_logistic(y, x, labels=None, ci=0.95):
    """Fit a logistic model and return an odds-ratio table with inference."""
    import numpy as np
    from statsmodels.api import Logit, add_constant

    y = np.asarray(y, dtype=float)
    x = np.atleast_2d(np.asarray(x, dtype=float))
    if x.shape[0] != y.size:
        x = x.T
    if x.shape[0] != y.size:
        raise ValueError("predictors must have one row per observation")
    names = list(labels) if labels else ["x" + str(i + 1) for i in range(x.shape[1])]
    design = add_constant(x, has_constant="add")
    fit = Logit(y, design).fit(disp=False)
    params = np.asarray(fit.params, dtype=float)
    se = np.asarray(fit.bse, dtype=float)
    pvals = np.asarray(fit.pvalues, dtype=float)
    conf = np.asarray(fit.conf_int(alpha=1 - ci), dtype=float)
    rows = []
    for i, name in enumerate(["intercept"] + names):
        rows.append({
            "term": name,
            "coef": float(params[i]),
            "se": float(se[i]),
            "or": float(np.exp(params[i])),
            "or_ci_low": float(np.exp(conf[i][0])),
            "or_ci_high": float(np.exp(conf[i][1])),
            "z": float(params[i] / se[i]) if se[i] > 0 else float("nan"),
            "p": float(pvals[i]),
        })
    fitted = np.asarray(fit.predict(design), dtype=float)
    metrics = {"pseudo_r2": float(fit.prsquared), "log_likelihood": float(fit.llf),
               "n": int(y.size), "events": int((y == 1).sum())}
    try:
        metrics["auc"] = pred_roc(y, fitted)["auc"]
    except ValueError:
        metrics["auc"] = float("nan")
    return {"model": "logistic", "terms": rows, "fitted": fitted.tolist(), "metrics": metrics}


def pred_nomogram(terms, reference=None):
    """Scale fitted coefficients into nomogram points (largest |beta| maps to 100 points)."""
    import numpy as np

    rows = [t for t in terms if t.get("term") != "intercept"]
    if not rows:
        raise ValueError("a nomogram needs at least one predictor term")
    betas = np.array([abs(float(t["coef"])) for t in rows], dtype=float)
    largest = float(betas.max())
    if largest <= 0:
        raise ValueError("all coefficients are zero; there is nothing to scale")
    points = []
    for term, mag in zip(rows, betas):
        span = float(term.get("range") or reference or 1.0)
        points.append({
            "term": term["term"],
            "coef": float(term["coef"]),
            "points_at_reference": 0.0,
            "points_per_unit": 100.0 * (mag / largest) / span,
            "points_per_largest_step": 100.0 * (mag / largest),
        })
    return {"points": points, "total_points": 100.0 * len(rows),
            "note": "points are relative to the largest absolute coefficient in this model"}


def pred_bootstrap_auc(y, x, labels=None, n_boot=200, seed=20261010):
    """Optimism-corrected AUC by bootstrap resampling (Harrell's method)."""
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import roc_auc_score

    y = np.asarray(y, dtype=float)
    x = np.atleast_2d(np.asarray(x, dtype=float))
    if x.shape[0] != y.size:
        x = x.T
    if len(np.unique(y)) < 2:
        raise ValueError("both outcome classes must be present")

    def fit_auc(yt, xt, yv, xv):
        model = LogisticRegression(max_iter=2000, solver="lbfgs")
        model.fit(xt, yt)
        return float(roc_auc_score(yv, model.predict_proba(xv)[:, 1]))

    apparent = fit_auc(y, x, y, x)
    rng = np.random.RandomState(int(seed))
    n = y.size
    optimism = []
    for _ in range(int(n_boot)):
        idx = rng.randint(0, n, n)
        if len(np.unique(y[idx])) < 2:
            continue
        try:
            auc_boot = fit_auc(y[idx], x[idx], y[idx], x[idx])
            auc_test = fit_auc(y[idx], x[idx], y, x)
        except Exception:
            continue
        optimism.append(auc_boot - auc_test)
    if not optimism:
        return {"apparent_auc": apparent, "corrected_auc": apparent, "bootstrap_runs": 0}
    return {
        "apparent_auc": apparent,
        "mean_optimism": float(np.mean(optimism)),
        "corrected_auc": apparent - float(np.mean(optimism)),
        "bootstrap_runs": len(optimism),
        "note": "quote the corrected AUC as the internal-validation estimate; it is still not external validation",
    }


def pred_risk_groups(probability, n_groups=3, labels=None):
    """Split predicted risks into groups by quantile and report the group cut points."""
    import numpy as np

    p = np.asarray(probability, dtype=float)
    qs = np.linspace(0, 1, int(n_groups) + 1)[1:-1]
    cuts = np.quantile(p, qs).tolist()
    names = list(labels) if labels else ["group" + str(i + 1) for i in range(int(n_groups))]
    edges = [-float("inf")] + cuts + [float("inf")]
    counts = []
    for i in range(int(n_groups)):
        lo, hi = edges[i], edges[i + 1]
        counts.append({"group": names[i], "n": int(((p > lo) & (p <= hi)).sum()), "low": lo, "high": hi})
    return {"groups": counts, "cut_points": cuts}


def pred_tripod_checklist():
    """The TRIPOD reporting items any prediction-model write-up must cover."""
    return {
        "source_of_data": "development vs validation cohort, setting, dates, eligibility",
        "outcome": "definition, measurement, time horizon, blinded assessment",
        "predictors": "candidate predictors, measurement, handling of missing data",
        "sample_size": "events per variable and the justification for it",
        "missing_data": "mechanism assumed and the handling method",
        "model_building": "variable selection, functional form, shrinkage",
        "performance": "discrimination (AUC/C-index) and calibration (slope, intercept, plot)",
        "clinical_utility": "decision-curve net benefit or equivalent",
        "internal_validation": "bootstrap/optimism-corrected estimates, not apparent values",
        "external_validation": "independent sample; state clearly when none is available",
        "limitations": "case-mix, spectrum effects, transportability",
    }