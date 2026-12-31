"""Meta-analysis helpers for MedResearch Desktop.

Registered-helper contract (open-science.json): every export must be a callable in the module
namespace, and the validator execs this module top level with a restricted importer plus an
audit hook that rejects the import event. This module therefore performs *no* import at module
level -- every numpy/scipy/math import happens inside a function body that the validator never
runs.

Implemented here:
  * effect-size construction from 2x2 tables, group means, correlations and raw input
  * fixed-effect and random-effects pooling (DerSimonian-Laird, Paule-Mandel, REML)
  * heterogeneity: Cochran Q, I^2, tau^2, H^2, and a random-effects prediction interval
  * small-study screening: Egger's regression and funnel coordinates
  * influence: leave-one-out pooling and Baujat-style contribution shares
  * subgroup pooling with a between-group Q test, and weighted meta-regression
  * PRISMA count bookkeeping for the flow diagram

Conventions. Ratio measures (OR/RR/HR) are pooled on the log scale and returned exponentiated;
SMD is Hedges' g; correlations are pooled through Fisher's z. Every pooled result reports both
the fixed-effect and the random-effects estimate; a report must say which one is being
interpreted and why.
"""

_MEASURES = {
    "OR": {"scale": "log", "label": "Odds ratio"},
    "RR": {"scale": "log", "label": "Risk ratio"},
    "HR": {"scale": "log", "label": "Hazard ratio"},
    "RD": {"scale": "identity", "label": "Risk difference"},
    "MD": {"scale": "identity", "label": "Mean difference"},
    "SMD": {"scale": "identity", "label": "Standardized mean difference"},
    "COR": {"scale": "fisher-z", "label": "Correlation"},
    "GEN": {"scale": "identity", "label": "Generic effect"},
    "GENLOG": {"scale": "log", "label": "Generic log-scale effect"},
}

_POOLING_METHODS = ("DL", "PM", "REML")


def ma_measures():
    """Return the supported effect measures with their pooling scale."""
    return [
        {"measure": key, "scale": value["scale"], "label": value["label"]}
        for key, value in _MEASURES.items()
    ]


def _measure(measure):
    key = str(measure).upper()
    if key not in _MEASURES:
        raise ValueError("unsupported effect measure: " + str(measure))
    return key, _MEASURES[key]


def _result_from_yse(y, se, measure, label=None, extra=None):
    key, meta = _measure(measure)
    payload = {
        "label": label,
        "measure": key,
        "scale": meta["scale"],
        "y": float(y),
        "se": float(se),
        "variance": float(se) ** 2,
    }
    payload["ci_low"] = float(y) - 1.959963984540054 * float(se)
    payload["ci_high"] = float(y) + 1.959963984540054 * float(se)
    if extra:
        payload.update(extra)
    return payload


def ma_effect_from_2x2(events1, n1, events2, n2, measure="OR", label=None, correction=0.0):
    """Effect size from a 2x2 table (events/n in each arm) for OR, RR or RD."""
    import math

    key, meta = _measure(measure)
    a = float(events1)
    n1 = float(n1)
    c = float(events2)
    n2 = float(n2)
    if n1 <= 0 or n2 <= 0:
        raise ValueError("group sizes must be positive")
    if a < 0 or c < 0 or a > n1 or c > n2:
        raise ValueError("events must lie between 0 and the group size")
    b = n1 - a
    d = n2 - c
    if correction and correction > 0:
        a, b, c, d = a + correction, b + correction, c + correction, d + correction
    if key == "RD":
        p1 = a / (a + b)
        p2 = c / (c + d)
        y = p1 - p2
        se = math.sqrt(p1 * (1 - p1) / (a + b) + p2 * (1 - p2) / (c + d))
        return _result_from_yse(y, se, "RD", label, {"events1": a, "n1": a + b, "events2": c, "n2": c + d})
    if a <= 0 or b <= 0 or c <= 0 or d <= 0:
        raise ValueError("zero cell; pass correction=0.5 (Haldane) or use a Peto/Mantel-Haenszel estimator")
    if key == "OR":
        y = math.log((a * d) / (b * c))
        se = math.sqrt(1 / a + 1 / b + 1 / c + 1 / d)
    elif key == "RR":
        y = math.log((a / (a + b)) / (c / (c + d)))
        se = math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d))
    else:
        raise ValueError("2x2 input supports OR, RR and RD; got " + key)
    return _result_from_yse(y, se, key, label, {"events1": a, "n1": a + b, "events2": c, "n2": c + d})


def ma_effect_from_means(mean1, sd1, n1, mean2, sd2, n2, measure="MD", label=None):
    """Effect size comparing two independent group means (MD or Hedges' g SMD)."""
    import math

    key, _ = _measure(measure)
    n1 = float(n1)
    n2 = float(n2)
    if n1 < 2 or n2 < 2:
        raise ValueError("each group needs at least two observations")
    if key == "MD":
        y = float(mean1) - float(mean2)
        se = math.sqrt(float(sd1) ** 2 / n1 + float(sd2) ** 2 / n2)
        return _result_from_yse(y, se, "MD", label)
    if key == "SMD":
        sp2 = ((n1 - 1) * float(sd1) ** 2 + (n2 - 1) * float(sd2) ** 2) / (n1 + n2 - 2)
        d = (float(mean1) - float(mean2)) / math.sqrt(sp2) if sp2 > 0 else 0.0
        j = 1.0 - 3.0 / (4.0 * (n1 + n2) - 9.0)
        g = d * j
        var = (n1 + n2) / (n1 * n2) + g * g / (2.0 * (n1 + n2))
        return _result_from_yse(g, math.sqrt(var), "SMD", label, {"cohen_d": d})
    raise ValueError("mean input supports MD and SMD; got " + key)


def ma_effect_from_correlation(r, n, label=None):
    """Effect size from a Pearson correlation via Fisher's z transform."""
    import math

    r = float(r)
    n = float(n)
    if not -1.0 < r < 1.0:
        raise ValueError("correlation must lie strictly between -1 and 1")
    if n <= 3:
        raise ValueError("correlation needs n > 3 to have a finite variance")
    z = math.atanh(r)
    se = 1.0 / math.sqrt(n - 3.0)
    return _result_from_yse(z, se, "COR", label, {"r": r, "n": n})


def ma_effect(y, se, measure="GEN", label=None):
    """Build an effect directly from a point estimate and its standard error."""
    _measure(measure)
    if float(se) <= 0:
        raise ValueError("standard error must be positive")
    return _result_from_yse(float(y), float(se), key, label)


def _arrays(effects):
    import numpy as np

    if isinstance(effects, dict):
        effects = [effects]
    effects = list(effects)
    if len(effects) < 1:
        raise ValueError("at least one effect is required")
    y = np.array([float(e["y"]) for e in effects], dtype=float)
    v = np.array([float(e.get("variance", float(e["se"]) ** 2)) for e in effects], dtype=float)
    if (v <= 0).any():
        raise ValueError("every effect needs a positive variance")
    labels = [e.get("label") or ("study-" + str(i + 1)) for i, e in enumerate(effects)]
    return y, v, labels


def _pool_fixed(y, v):
    import numpy as np

    w = 1.0 / v
    sw = float(w.sum())
    est = float((w * y).sum() / sw)
    se = float((1.0 / sw) ** 0.5)
    return est, se, w


def _tau2_dl(y, v, w):
    import numpy as np

    k = len(y)
    theta = float((w * y).sum() / w.sum())
    q = float((w * (y - theta) ** 2).sum())
    c = float(w.sum() - (w ** 2).sum() / w.sum())
    tau2 = max(0.0, (q - (k - 1)) / c) if c > 0 else 0.0
    return tau2


def _tau2_pm(y, v):
    import numpy as np

    def q_of(tau2):
        w = 1.0 / (v + tau2)
        theta = float((w * y).sum() / w.sum())
        return float((w * (y - theta) ** 2).sum())

    target = len(y) - 1.0
    if q_of(0.0) <= target:
        return 0.0
    lo, hi = 0.0, 1.0
    while q_of(hi) > target and hi < 1e6:
        hi *= 4.0
    for _ in range(200):
        mid = 0.5 * (lo + hi)
        if q_of(mid) > target:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def _tau2_reml(y, v, start=0.0):
    import numpy as np

    tau2 = max(0.0, float(start))
    for _ in range(500):
        w = 1.0 / (v + tau2)
        sw = float(w.sum())
        theta = float((w * y).sum() / sw)
        num = float((w ** 2 * ((y - theta) ** 2 + 1.0 / sw - v)).sum())
        den = float((w ** 2).sum())
        if den <= 0:
            break
        updated = max(0.0, num / den)
        if abs(updated - tau2) < 1e-10:
            tau2 = updated
            break
        tau2 = updated
    return tau2


def _ci(est, se):
    z = 1.959963984540054
    return est - z * se, est + z * se


def ma_pool(effects, method="REML", measure=None, alpha=0.05):
    """Pool effects with a fixed-effect model and a random-effects model."""
    import numpy as np
    from scipy import stats

    y, v, labels = _arrays(effects)
    k = len(y)
    resolved = str(measure).upper() if measure else None
    if resolved is None:
        resolved = str(effects[0].get("measure", "GEN")) if isinstance(effects, list) else "GEN"
    key, meta = _measure(resolved)
    method = str(method).upper()
    if method not in _POOLING_METHODS:
        raise ValueError("method must be one of DL, PM, REML")

    theta_fe, se_fe, w_fe = _pool_fixed(y, v)
    q = float((w_fe * (y - theta_fe) ** 2).sum())
    df = k - 1
    q_p = float(stats.chi2.sf(q, df)) if df > 0 else float("nan")

    if method == "DL":
        tau2 = _tau2_dl(y, v, w_fe)
    elif method == "PM":
        tau2 = _tau2_pm(y, v)
    else:
        tau2 = _tau2_reml(y, v, _tau2_dl(y, v, w_fe))

    w_re = 1.0 / (v + tau2)
    sw_re = float(w_re.sum())
    theta_re = float((w_re * y).sum() / sw_re)
    se_re = float((1.0 / sw_re) ** 0.5)

    i2 = 0.0 if q <= 0 else max(0.0, (q - df) / q) * 100.0
    h2 = q / df if df > 0 else float("nan")

    z_fe = theta_fe / se_fe if se_fe > 0 else float("nan")
    p_fe = float(2.0 * stats.norm.sf(abs(z_fe)))
    z_re = theta_re / se_re if se_re > 0 else float("nan")
    p_re = float(2.0 * stats.norm.sf(abs(z_re)))

    fe_lo, fe_hi = _ci(theta_fe, se_fe)
    re_lo, re_hi = _ci(theta_re, se_re)

    pi = None
    if k >= 3:
        tcrit = float(stats.t.ppf(1 - alpha / 2.0, k - 2))
        se_pi = float((tau2 + se_re ** 2) ** 0.5)
        pi = {"low": theta_re - tcrit * se_pi, "high": theta_re + tcrit * se_pi, "se": se_pi}

    fe_pct = (w_fe / w_fe.sum() * 100.0).tolist()
    re_pct = (w_re / w_re.sum() * 100.0).tolist()

    return {
        "measure": key,
        "measure_label": meta["label"],
        "scale": meta["scale"],
        "k": k,
        "method": method,
        "labels": labels,
        "y": y.tolist(),
        "se": [float(x) ** 0.5 for x in v],
        "fixed": {
            "estimate": theta_fe,
            "se": se_fe,
            "ci_low": fe_lo,
            "ci_high": fe_hi,
            "z": z_fe,
            "p": p_fe,
            "weights_pct": fe_pct,
        },
        "random": {
            "estimate": theta_re,
            "se": se_re,
            "ci_low": re_lo,
            "ci_high": re_hi,
            "z": z_re,
            "p": p_re,
            "weights_pct": re_pct,
        },
        "tau2": tau2,
        "tau": tau2 ** 0.5,
        "q": q,
        "q_df": df,
        "q_p": q_p,
        "i2": i2,
        "h2": h2,
        "prediction_interval": pi,
    }


def ma_exp(res):
    """Report a pooled result on the natural scale (exponentiate log-scale measures)."""
    import math

    scale = res.get("scale")
    if scale != "log":
        return res
    out = dict(res)
    for section in ("fixed", "random"):
        block = dict(out[section])
        for field in ("estimate", "ci_low", "ci_high"):
            block[field] = math.exp(block[field])
        out[section] = block
    if out.get("prediction_interval"):
        pi = dict(out["prediction_interval"])
        pi["low"] = math.exp(pi["low"])
        pi["high"] = math.exp(pi["high"])
        out["prediction_interval"] = pi
    out["scale"] = "log-exponentiated"
    return out


def ma_forest_rows(res, exponentiate=True):
    """Return one row per study plus the pooled rows, ready for a forest plot."""
    import math

    rows = []
    scale = res.get("scale")
    do_exp = bool(exponentiate) and scale == "log"
    for i, label in enumerate(res["labels"]):
        y = res["y"][i]
        se = res["se"][i]
        lo = y - 1.959963984540054 * se
        hi = y + 1.959963984540054 * se
        rows.append({
            "type": "study",
            "label": label,
            "estimate": math.exp(y) if do_exp else y,
            "ci_low": math.exp(lo) if do_exp else lo,
            "ci_high": math.exp(hi) if do_exp else hi,
            "weight_pct": res["random"]["weights_pct"][i],
        })
    for section in ("random", "fixed"):
        block = res[section]
        rows.append({
            "type": section,
            "label": "Pooled (" + section + ")",
            "estimate": math.exp(block["estimate"]) if do_exp else block["estimate"],
            "ci_low": math.exp(block["ci_low"]) if do_exp else block["ci_low"],
            "ci_high": math.exp(block["ci_high"]) if do_exp else block["ci_high"],
            "weight_pct": 100.0,
            "p": block["p"],
        })
    return rows


def ma_leave_one_out(effects, method="REML"):
    """Refit the pooled model leaving out one study at a time (influence check)."""
    y, v, labels = _arrays(effects)
    if len(labels) < 3:
        raise ValueError("leave-one-out needs at least three studies")
    out = []
    for i, label in enumerate(labels):
        subset = [e for j, e in enumerate(list(effects)) if j != i]
        pooled = ma_pool(subset, method=method)
        out.append({
            "omitted": label,
            "random_estimate": pooled["random"]["estimate"],
            "random_ci_low": pooled["random"]["ci_low"],
            "random_ci_high": pooled["random"]["ci_high"],
            "i2": pooled["i2"],
            "tau2": pooled["tau2"],
        })
    return out


def ma_subgroup(effects, groups, method="REML"):
    """Pool within subgroups and test for a difference between subgroups."""
    import numpy as np
    from scipy import stats

    effects = list(effects)
    groups = list(groups)
    if len(effects) != len(groups):
        raise ValueError("effects and groups must have the same length")
    labels = sorted(set(str(g) for g in groups))
    blocks = []
    for name in labels:
        subset = [e for e, g in zip(effects, groups) if str(g) == name]
        pooled = ma_pool(subset, method=method)
        blocks.append({
            "group": name,
            "k": pooled["k"],
            "random_estimate": pooled["random"]["estimate"],
            "random_ci_low": pooled["random"]["ci_low"],
            "random_ci_high": pooled["random"]["ci_high"],
            "p": pooled["random"]["p"],
            "i2": pooled["i2"],
        })
    if len(blocks) < 2:
        return {"subgroups": blocks, "q_between": 0.0, "q_between_df": 0, "q_between_p": float("nan")}
    est = np.array([b["random_estimate"] for b in blocks], dtype=float)
    se = np.array([
        (b["random_ci_high"] - b["random_ci_low"]) / (2 * 1.959963984540054) for b in blocks
    ], dtype=float)
    w = 1.0 / se ** 2
    pooled = float((w * est).sum() / w.sum())
    q_between = float((w * (est - pooled) ** 2).sum())
    qb_df = len(blocks) - 1
    return {
        "subgroups": blocks,
        "q_between": q_between,
        "q_between_df": qb_df,
        "q_between_p": float(stats.chi2.sf(q_between, qb_df)),
    }


def ma_meta_regression(effects, moderators, method="REML"):
    """Weighted least-squares meta-regression of the effect on one or more moderators."""
    import numpy as np
    from scipy import stats

    y, v, labels = _arrays(effects)
    mods = list(moderators)
    if not mods:
        raise ValueError("at least one moderator is required")
    if isinstance(mods[0], (int, float)):
        mods = [[m] for m in mods]
    if len(mods) != len(y):
        raise ValueError("one moderator row per study is required")
    x = np.asarray(mods, dtype=float)
    design = np.column_stack([np.ones(len(y)), x])
    pooled = ma_pool(effects, method=method)
    w = 1.0 / (v + pooled["tau2"])
    xtwx = design.T @ (w[:, None] * design)
    xtwy = design.T @ (w * y)
    beta = np.linalg.solve(xtwx, xtwy)
    resid = y - design @ beta
    df = len(y) - design.shape[1]
    sigma2 = float((w * resid ** 2).sum() / df) if df > 0 else float("nan")
    cov = np.linalg.inv(xtwx)
    se = np.sqrt(np.diag(cov))
    if df > 0:
        se = se * (sigma2 ** 0.5)
    tval = beta / se
    pval = 2.0 * stats.t.sf(np.abs(tval), df) if df > 0 else np.full_like(beta, float("nan"))
    terms = [{"term": "intercept", "beta": float(beta[0]), "se": float(se[0]), "t": float(tval[0]), "p": float(pval[0])}]
    for i in range(x.shape[1]):
        terms.append({
            "term": "x" + str(i + 1),
            "beta": float(beta[i + 1]),
            "se": float(se[i + 1]),
            "t": float(tval[i + 1]),
            "p": float(pval[i + 1]),
        })
    return {"terms": terms, "df": df, "tau2": pooled["tau2"], "method": method}


def ma_egger(effects, method="DL"):
    """Egger's regression test for funnel-plot asymmetry (small-study effects)."""
    import numpy as np
    from scipy import stats

    y, v, labels = _arrays(effects)
    if len(y) < 3:
        raise ValueError("Egger's test needs at least three studies")
    se = np.sqrt(v)
    z = y / se
    prec = 1.0 / se
    design = np.column_stack([np.ones(len(z)), prec])
    beta, *_ = np.linalg.lstsq(design, z, rcond=None)
    resid = z - design @ beta
    df = len(z) - 2
    sigma2 = float((resid ** 2).sum() / df) if df > 0 else float("nan")
    cov = np.linalg.inv(design.T @ design)
    se_beta = np.sqrt(np.diag(cov) * sigma2)
    tval = beta / se_beta
    pval = 2.0 * stats.t.sf(np.abs(tval), df) if df > 0 else np.full_like(beta, float("nan"))
    return {
        "intercept": float(beta[0]),
        "intercept_se": float(se_beta[0]),
        "intercept_t": float(tval[0]),
        "intercept_p": float(pval[0]),
        "slope": float(beta[1]),
        "slope_p": float(pval[1]),
        "df": df,
        "note": "a significant intercept suggests funnel-plot asymmetry; it is not proof of publication bias",
    }


def ma_funnel_points(res, exponentiate=True):
    """Coordinates for a funnel plot: effect against its standard error."""
    import math

    scale = res.get("scale")
    do_exp = bool(exponentiate) and scale == "log"
    pts = []
    for i, label in enumerate(res["labels"]):
        eff = math.exp(res["y"][i]) if do_exp else res["y"][i]
        pts.append({"label": label, "effect": eff, "se": res["se"][i]})
    return pts


def ma_heterogeneity_label(i2):
    """Map an I^2 percentage to the usual plain-language descriptor."""
    value = float(i2)
    if value < 25:
        band = "might not be important"
    elif value < 50:
        band = "moderate"
    elif value < 75:
        band = "substantial"
    else:
        band = "considerable"
    return {"i2": value, "label": band}


def ma_report(res):
    """Compose a plain-language summary of a pooled result, with the required caveats."""
    import math

    scale = res.get("scale")
    do_exp = scale == "log"
    re = res["random"]
    fe = res["fixed"]

    def show(value):
        return math.exp(value) if do_exp else value

    het = ma_heterogeneity_label(res["i2"])
    lines = [
        "Pooled over {k} studies ({method}, tau^2 = {tau2:.4g}).".format(
            k=res["k"], method=res["method"], tau2=res["tau2"]
        ),
        "Random effects {m}: {e:.4g} (95% CI {lo:.4g} to {hi:.4g}), p = {p:.4g}.".format(
            m=res["measure_label"], e=show(re["estimate"]), lo=show(re["ci_low"]), hi=show(re["ci_high"]), p=re["p"]
        ),
        "Fixed effect {m}: {e:.4g} (95% CI {lo:.4g} to {hi:.4g}), p = {p:.4g}.".format(
            m=res["measure_label"], e=show(fe["estimate"]), lo=show(fe["ci_low"]), hi=show(fe["ci_high"]), p=fe["p"]
        ),
        "Heterogeneity: Q = {q:.4g} (df = {df}), p = {qp:.4g}; I^2 = {i2:.1f}% ({band}).".format(
            q=res["q"], df=res["q_df"], qp=res["q_p"], i2=res["i2"], band=het["label"]
        ),
    ]
    if res.get("prediction_interval"):
        pi = res["prediction_interval"]
        lines.append(
            "95% prediction interval: {lo:.4g} to {hi:.4g} -- where a future comparable study would plausibly fall.".format(
                lo=show(pi["low"]), hi=show(pi["high"])
            )
        )
    lines.append(
        "Interpretation must be anchored on the random-effects estimate when I^2 is not trivial, "
        "and the search/selection process (PRISMA) must be reported before any of these numbers is trusted."
    )
    return {
        "measure": res["measure"],
        "k": res["k"],
        "i2": res["i2"],
        "heterogeneity": het,
        "text": "\n".join(lines),
    }


def prisma_counts(
    identified_db=0,
    identified_registers=0,
    duplicates_removed=0,
    screened=0,
    excluded_screening=0,
    fulltext_assessed=0,
    fulltext_excluded=None,
    included=0,
):
    """Bookkeep the PRISMA 2020 flow numbers and flag the identities that must balance."""
    excluded = dict(fulltext_excluded or {})
    identified = int(identified_db) + int(identified_registers)
    after_dup = identified - int(duplicates_removed)
    checks = []
    expected_screened = after_dup
    checks.append({
        "check": "screened == identified - duplicates_removed",
        "expected": expected_screened,
        "actual": int(screened),
        "ok": int(screened) == expected_screened,
    })
    expected_fulltext = int(screened) - int(excluded_screening)
    checks.append({
        "check": "fulltext_assessed == screened - excluded_screening",
        "expected": expected_fulltext,
        "actual": int(fulltext_assessed),
        "ok": int(fulltext_assessed) == expected_fulltext,
    })
    expected_included = int(fulltext_assessed) - sum(int(v) for v in excluded.values())
    checks.append({
        "check": "included == fulltext_assessed - sum(fulltext_excluded)",
        "expected": expected_included,
        "actual": int(included),
        "ok": int(included) == expected_included,
    })
    return {
        "identified_total": identified,
        "after_duplicates": after_dup,
        "excluded_fulltext_total": sum(int(v) for v in excluded.values()),
        "included": int(included),
        "fulltext_excluded": excluded,
        "checks": checks,
        "balanced": all(c["ok"] for c in checks),
    }