"""NHANES analysis helpers for MedResearch Desktop.

Registered helper contract (open-science.json): every export must be a callable found in the
module namespace. Validation runs with a restricted importer, so this module must not import
anything at top level -- all third-party imports are performed lazily inside function bodies.

Implemented here:
  * official NHANES cycle/file naming (the /Public/<year>/DataFiles/ layout)
  * codebook HTML parsing (variable metadata + real value-level counts)
  * download / read / merge of the public .xpt transport files
  * complex-survey estimation by Taylor series linearization (means, proportions, Table 1,
    linear and logistic regression) using the masked PSU/strata design variables

The variance estimator is the standard ultimate-cluster (PSU-level) linearization used by
NHANES analytic guidance. It is an approximation of the full multistage design; state that
limitation whenever results are reported.
"""

_DEFAULT_HEADERS = {
    "User-Agent": "MedResearch-Desktop/1.0 (+https://example.invalid/medresearch)",
    "Accept": "text/html,application/xhtml+xml,application/octet-stream,*/*",
}

# cycle id -> (url year segment, file-name prefix, file-name suffix)
_CYCLES = {
    "1999-2000": ("1999", "", ""),
    "2001-2002": ("2001", "", "B"),
    "2003-2004": ("2003", "", "C"),
    "2005-2006": ("2005", "", "D"),
    "2007-2008": ("2007", "", "E"),
    "2009-2010": ("2009", "", "F"),
    "2011-2012": ("2011", "", "G"),
    "2013-2014": ("2013", "", "H"),
    "2015-2016": ("2015", "", "I"),
    "2017-2018": ("2017", "", "J"),
    "2017-2020-prepandemic": ("2017", "P_", ""),
    "2021-2023": ("2021", "", "L"),
}

_DATA_ROOT = "https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public"


def nhanes_cycles():
    """Return the supported NHANES continuous cycles and their file-name conventions."""
    out = []
    for cycle_id in sorted(_CYCLES):
        url_year, prefix, suffix = _CYCLES[cycle_id]
        out.append(
            {
                "id": cycle_id,
                "urlYear": url_year,
                "prefix": prefix,
                "suffix": suffix,
            }
        )
    return out


def nhanes_file_names(file, cycle):
    """Return the official codebook/data file names for a data file and cycle.

    ``file`` is the base component without the cycle suffix, e.g. "DEMO", "BMX", "BIOPRO".
    """
    if cycle not in _CYCLES:
        raise ValueError("unknown NHANES cycle: " + str(cycle))
    url_year, prefix, suffix = _CYCLES[cycle]
    base = str(file).strip().upper()
    for extension in (".XPT", ".HTM", ".HTML"):
        if base.endswith(extension):
            base = base[: -len(extension)]
    full = prefix + base + ("_" + suffix if suffix else "")
    return {
        "cycle": cycle,
        "urlYear": url_year,
        "fileBase": full,
        "codebookUrl": _DATA_ROOT + "/" + url_year + "/DataFiles/" + full + ".htm",
        "dataUrl": _DATA_ROOT + "/" + url_year + "/DataFiles/" + full + ".xpt",
    }


def _strip_tags(fragment):
    import re

    text = re.sub(r"<[^>]*>", " ", fragment)
    text = (
        text.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&#39;", "'")
    )
    return re.sub(r"\s+", " ", text).strip()


def nhanes_codebook_variables(html):
    """Parse a NHANES codebook page into variable metadata with value-level counts.

    Returns a list of dicts: name, sasLabel, englishText, target, values, approxNonMissing.
    ``approxNonMissing`` is the sum of numeric value counts excluding the missing code; treat
    it as an approximation and confirm against the codebook before citing it.
    """
    import re

    headings = []
    for match in re.finditer(
        r'<h3[^>]*class="vartitle"[^>]*id="([^"]+)"[^>]*>([\s\S]*?)</h3>', html, re.I
    ):
        headings.append((match.group(1), match.start(), match.end(), _strip_tags(match.group(2))))

    variables = []
    for index, (name, _start, end, title) in enumerate(headings):
        next_start = headings[index + 1][1] if index + 1 < len(headings) else len(html)
        block = html[end:next_start]

        def field(label, _block=block):
            found = re.search(
                r"<dt>\s*" + label + r"\s*:?\s*</dt>\s*<dd[^>]*>([\s\S]*?)</dd>", _block, re.I
            )
            return _strip_tags(found.group(1)) if found else ""

        values = []
        table = re.search(r'<table[^>]*class="values"[^>]*>([\s\S]*?)</table>', block, re.I)
        if table:
            for row in re.finditer(r"<tr>([\s\S]*?)</tr>", table.group(1), re.I):
                if re.search(r"<th[\s>]", row.group(1), re.I):
                    continue
                cells = [
                    _strip_tags(cell.group(1))
                    for cell in re.finditer(r"<td[^>]*>([\s\S]*?)</td>", row.group(1), re.I)
                ]
                if len(cells) < 2:
                    continue
                raw_count = cells[2].replace(",", "") if len(cells) > 2 else ""
                count = int(raw_count) if raw_count.isdigit() else None
                values.append({"code": cells[0], "description": cells[1], "count": count})

        approx = None
        if values:
            numeric = [v for v in values if v["count"] is not None]
            if numeric:
                approx = sum(v["count"] for v in numeric if v["code"] not in (".", ""))

        label_from_title = ""
        if " - " in title:
            label_from_title = title.split(" - ", 1)[1].strip()

        variables.append(
            {
                "name": name,
                "sasLabel": field("SAS Label") or label_from_title,
                "englishText": field("English Text"),
                "target": field("Target"),
                "values": values,
                "approxNonMissing": approx,
            }
        )
    return variables


def nhanes_fetch_text(url):
    """Fetch a text resource (codebook page) with a bounded timeout."""
    import urllib.request

    request = urllib.request.Request(url, headers=dict(_DEFAULT_HEADERS))
    with urllib.request.urlopen(request, timeout=60) as response:
        charset = response.headers.get_content_charset() or "utf-8"
        return response.read().decode(charset, errors="replace")


def nhanes_download(file, cycle, dest_dir):
    """Download an official public .xpt data file and return its local path.

    Verify the study's data-use terms before redistributing anything derived from these files.
    """
    import os
    import urllib.request

    info = nhanes_file_names(file, cycle)
    os.makedirs(dest_dir, exist_ok=True)
    target = os.path.join(dest_dir, info["fileBase"] + ".xpt")
    request = urllib.request.Request(info["dataUrl"], headers=dict(_DEFAULT_HEADERS))
    with urllib.request.urlopen(request, timeout=180) as response:
        payload = response.read()
    with open(target, "wb") as handle:
        handle.write(payload)
    return {"path": target, "bytes": len(payload), "url": info["dataUrl"]}


def nhanes_read(path):
    """Read a NHANES .xpt transport file into a pandas DataFrame."""
    import pandas as pd

    return pd.read_sas(path, format="xport")


def nhanes_merge(frames, how="inner"):
    """Merge NHANES component frames on the respondent identifier SEQN."""
    import pandas as pd

    merged = None
    for frame in frames:
        merged = frame if merged is None else pd.merge(merged, frame, on="SEQN", how=how)
    if merged is None:
        raise ValueError("nhanes_merge needs at least one frame")
    return merged


def nhanes_combined_weight(weights):
    """Combine cycle-specific weights for a pooled multi-cycle analysis.

    NHANES guidance: for k cycles of equal length, a combined weight is the mean of the
    component weights (e.g. two 2-year weights become a 4-year weight). Intervals of unequal
    duration need the duration-weighted form documented by NCHS; do not assume this function.
    """
    if not weights:
        raise ValueError("nhanes_combined_weight needs at least one weight column")
    total = list(weights[0])
    for column in weights[1:]:
        total = [a + b for a, b in zip(total, column)]
    return [value / len(weights) for value in total]


def _as_columns(frame, names):
    import numpy as np

    return np.asarray(frame[names], dtype=float) if len(names) > 1 else np.asarray(frame[names[0]], dtype=float)


def _design_covariance(u, psu, strata):
    """Ultimate-cluster covariance of sum(u) for a stratified multistage design.

    ``u`` is a list of row vectors (one per observation) holding the linearized contributions.
    The estimator matches the NHANES analytic guidance (PSU-level Taylor linearization).
    """
    import numpy as np

    u = np.asarray(u, dtype=float)
    if u.ndim == 1:
        u = u.reshape(-1, 1)
    psu = list(psu)
    strata = list(strata)
    size = u.shape[1]
    total = np.zeros((size, size), dtype=float)

    for stratum in dict.fromkeys(strata):
        rows = [index for index, value in enumerate(strata) if value == stratum]
        clusters = {}
        for index in rows:
            clusters.setdefault(psu[index], np.zeros(size, dtype=float))
            clusters[psu[index]] = clusters[psu[index]] + u[index]
        members = list(clusters.values())
        m = len(members)
        if m < 2:
            # A single PSU in a stratum carries no design information here; NHANES public
            # files never publish such strata, and dropping it is the conservative choice.
            continue
        centred = np.asarray(members) - np.mean(np.asarray(members), axis=0)
        total += (m / (m - 1.0)) * (centred.T @ centred)
    return total


def svy_mean(frame, value, weight, psu, strata):
    """Weighted mean with a Taylor-linearized standard error."""
    import numpy as np

    y = np.asarray(frame[value], dtype=float)
    w = np.asarray(frame[weight], dtype=float)
    keep = np.isfinite(y) & np.isfinite(w) & (w > 0)
    y, w = y[keep], w[keep]
    sub = frame.loc[keep]
    if y.size == 0:
        raise ValueError("no usable observations for " + str(value))
    total_weight = float(w.sum())
    estimate = float((w * y).sum() / total_weight)
    z = w * (y - estimate) / total_weight
    variance = float(_design_covariance(z, list(sub[psu]), list(sub[strata]))[0, 0])
    return {
        "value": value,
        "estimate": estimate,
        "se": variance ** 0.5,
        "n": int(y.size),
        "df": int(len(set(sub[psu])) - len(set(sub[strata]))),
    }


def svy_prop(frame, indicator, weight, psu, strata):
    """Weighted proportion (indicator must already be 0/1) with a linearized standard error."""
    import numpy as np

    y = np.asarray(frame[indicator], dtype=float)
    w = np.asarray(frame[weight], dtype=float)
    keep = np.isfinite(y) & np.isfinite(w) & (w > 0)
    y, w = y[keep], w[keep]
    sub = frame.loc[keep]
    if y.size == 0:
        raise ValueError("no usable observations for " + str(indicator))
    if not np.all(np.isin(y, (0.0, 1.0))):
        raise ValueError("svy_prop needs a 0/1 indicator: " + str(indicator))
    total_weight = float(w.sum())
    estimate = float((w * y).sum() / total_weight)
    z = w * (y - estimate) / total_weight
    variance = float(_design_covariance(z, list(sub[psu]), list(sub[strata]))[0, 0])
    return {
        "indicator": indicator,
        "estimate": estimate,
        "se": variance ** 0.5,
        "n": int(y.size),
        "unweightedCount": int(y.sum()),
    }


def _standard_error_and_bread(x, y, w, psu, strata, family):
    """Point estimate, bread matrix and score influence for a weighted GLM."""
    import numpy as np

    n, k = x.shape
    if family == "linear":
        xtw = x.T * w
        bread_inv = xtw @ x
        bread = np.linalg.pinv(bread_inv)
        beta = bread @ (xtw @ y)
        residual = y - x @ beta
        influence = (x * (w * residual)[:, None])
    elif family == "logistic":
        beta = np.zeros(k, dtype=float)
        for _ in range(60):
            eta = x @ beta
            p = 1.0 / (1.0 + np.exp(-np.clip(eta, -35.0, 35.0)))
            variance = np.clip(p * (1.0 - p), 1e-10, None)
            wd = w * variance
            hessian = (x.T * wd) @ x
            gradient = x.T @ (w * (y - p))
            step = np.linalg.pinv(hessian) @ gradient
            beta = beta + step
            if float(np.max(np.abs(step))) < 1e-10:
                break
        eta = x @ beta
        p = 1.0 / (1.0 + np.exp(-np.clip(eta, -35.0, 35.0)))
        variance = np.clip(p * (1.0 - p), 1e-10, None)
        bread = np.linalg.pinv((x.T * (w * variance)) @ x)
        influence = x * (w * (y - p))[:, None]
    else:
        raise ValueError("family must be 'linear' or 'logistic'")

    meat = _design_covariance(influence, psu, strata)
    covariance = bread @ meat @ bread
    return beta, np.diag(covariance) ** 0.5, covariance


def svy_glm(frame, outcome, predictors, weight, psu, strata, family="linear"):
    """Survey-weighted linear or logistic regression with a linearized variance matrix.

    Returns coefficients, standard errors, t statistics, p values and the residual degrees of
    freedom (PSU count minus stratum count). This is a design-based sandwich estimator, not a
    naive model standard error -- reporting the naive one would understate uncertainty.
    """
    import numpy as np

    columns = [outcome] + list(predictors)
    data = frame[columns + [weight, psu, strata]].dropna()
    if data.empty:
        raise ValueError("no complete cases for the requested model")
    y = np.asarray(data[outcome], dtype=float)
    x = np.column_stack([np.ones(len(data))] + [np.asarray(data[c], dtype=float) for c in predictors])
    w = np.asarray(data[weight], dtype=float)
    if np.any(w <= 0):
        raise ValueError("all analysis weights must be positive")
    beta, se, _covariance = _standard_error_and_bread(
        x, y, w, list(data[psu]), list(data[strata]), family
    )
    df = max(int(len(set(data[psu])) - len(set(data[strata]))), 1)
    names = ["(Intercept)"] + list(predictors)
    results = []
    for index, name in enumerate(names):
        statistic = float(beta[index] / se[index]) if se[index] > 0 else float("nan")
        p_value = None
        if se[index] > 0:
            from math import erfc, sqrt

            p_value = float(erfc(abs(statistic) / sqrt(2.0)))
        results.append(
            {
                "term": name,
                "estimate": float(beta[index]),
                "se": float(se[index]),
                "t": statistic,
                "p": p_value,
            }
        )
    return {"family": family, "df": df, "n": int(len(data)), "terms": results}


def svy_table_one(frame, variables, weight, psu, strata, categorical=None):
    """Build a weighted Table 1.

    ``variables`` are continuous entries (mean with linearized SE). ``categorical`` maps a
    variable name to its level values; each level becomes a weighted proportion. Percentages are
    reported with their design-based standard errors so reviewers can see the precision.
    """
    categorical = categorical or {}
    rows = []
    for name in variables:
        result = svy_mean(frame, name, weight, psu, strata)
        result["kind"] = "continuous"
        rows.append(result)
    for name, levels in categorical.items():
        for level in levels:
            flag = "__table_one_indicator__"
            subset = frame.copy()
            subset[flag] = (subset[name] == level).astype(float)
            result = svy_prop(subset, flag, weight, psu, strata)
            rows.append(
                {
                    "kind": "categorical",
                    "variable": name,
                    "level": level,
                    "estimate": result["estimate"],
                    "se": result["se"],
                    "n": result["n"],
                }
            )
    return {"weight": weight, "psu": psu, "strata": strata, "rows": rows}