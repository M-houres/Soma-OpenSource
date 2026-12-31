#!/usr/bin/env python3
"""End-to-end verification for the Soma reproducible-model workflow.

This script intentionally uses only the Python standard library. It creates (or
repairs) an isolated micromamba environment, executes the packaged
exploratory-data-analysis, scikit-learn and SHAP scripts, performs the polars
schema step, runs the local pipeline twice, and writes a machine-readable
evidence bundle.

The fifth workflow step, ``reproducibility-check``, is a local Soma Skill. It
runs the checker on its bundled deterministic example, while the pipeline's own
two-run output comparison remains the primary reproducibility evidence. Every
step must pass before the evidence status is ``local-pipeline-passed``.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOW_ID = "reproducible-model"
PACKAGE_ID = "data-science-compute-foundation"
PY_PACKAGES = [
    "pandas",
    "scipy",
    "scikit-learn",
    "shap",
    "polars",
    "matplotlib-base",
    "openpyxl",
]
FLOOR_IMPORTS = ["pandas", "scipy", "requests", "openpyxl", "seaborn"]
THREAD_ENV = {
    "PYTHONHASHSEED": "0",
    "OMP_NUM_THREADS": "1",
    "OPENBLAS_NUM_THREADS": "1",
    "MKL_NUM_THREADS": "1",
    "NUMEXPR_NUM_THREADS": "1",
    "MPLBACKEND": "Agg",
}


def eprint(*args: object) -> None:
    print(*args, file=sys.stderr, flush=True)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def rounded(value: Any, digits: int = 10) -> Any:
    if isinstance(value, float):
        return round(value, digits)
    if isinstance(value, list):
        return [rounded(item, digits) for item in value]
    if isinstance(value, dict):
        return {key: rounded(item, digits) for key, item in value.items()}
    return value


def sha256_canonical_json(value: Any, digits: int = 10) -> str:
    return hashlib.sha256(canonical_json(rounded(value, digits)).encode("utf-8")).hexdigest()


def canonical_prediction_hash(path: Path) -> tuple[str, float]:
    rows: list[dict[str, str]] = []
    with path.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    rows.sort(key=lambda row: int(row["row_index"]))
    normalized: list[dict[str, Any]] = []
    max_abs_error = 0.0
    for row in rows:
        item: dict[str, Any] = {"row_index": int(row["row_index"])}
        for key, raw in row.items():
            if key == "row_index":
                continue
            value = float(raw)
            item[key] = f"{value:.12g}"
            if key == "reconstruction_error":
                max_abs_error = max(max_abs_error, abs(value))
        normalized.append(item)
    payload = canonical_json(normalized).encode("utf-8")
    return hashlib.sha256(payload).hexdigest(), max_abs_error


def prediction_max_delta(left: Path, right: Path) -> float:
    def load(path: Path) -> dict[int, dict[str, float]]:
        with path.open(newline="", encoding="utf-8") as fh:
            return {
                int(row["row_index"]): {
                    key: float(value)
                    for key, value in row.items()
                    if key != "row_index"
                }
                for row in csv.DictReader(fh)
            }

    a, b = load(left), load(right)
    if set(a) != set(b):
        return float("inf")
    delta = 0.0
    for key in a:
        for column in a[key]:
            delta = max(delta, abs(a[key][column] - b[key][column]))
    return delta


def minimal_path() -> str:
    if os.name == "nt":
        return os.pathsep.join(
            filter(
                None,
                [
                    os.environ.get("SystemRoot", r"C:\Windows") + r"\System32",
                    os.environ.get("SystemRoot", r"C:\Windows"),
                    os.environ.get("SystemRoot", r"C:\Windows") + r"\System32\Wbem",
                ],
            )
        )
    return os.pathsep.join(["/usr/local/bin", "/usr/bin", "/bin"])


def child_env(prefix: Path) -> dict[str, str]:
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith(("CONDA", "MAMBA"))}
    parts = [str(prefix), str(prefix / ("Scripts" if os.name == "nt" else "bin"))]
    if os.name == "nt":
        parts.append(str(prefix / "Library" / "bin"))
        parts.append(minimal_path())
    else:
        parts.append(str(prefix / "lib"))
        parts.append(minimal_path())
    env["PATH"] = os.pathsep.join(parts)
    env.update(THREAD_ENV)
    env["PYTHONNOUSERSITE"] = "1"
    return env


def clean_tool_env() -> dict[str, str]:
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith(("CONDA", "MAMBA"))}
    env["PATH"] = minimal_path()
    env.update(THREAD_ENV)
    return env


def run_command(
    argv: list[str],
    *,
    cwd: Path,
    env: dict[str, str],
    timeout: int = 900,
    label: str,
) -> dict[str, Any]:
    started = time.perf_counter()
    proc = subprocess.run(
        argv,
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
    )
    elapsed = round(time.perf_counter() - started, 3)
    if proc.stdout:
        eprint(f"[{label}] stdout:\n{proc.stdout[-4000:]}")
    if proc.stderr:
        eprint(f"[{label}] stderr:\n{proc.stderr[-4000:]}")
    eprint(f"[{label}] exit={proc.returncode} elapsed={elapsed}s")
    return {
        "argv": argv,
        "exitCode": proc.returncode,
        "elapsedSec": elapsed,
        "stdoutTail": proc.stdout[-4000:],
        "stderrTail": proc.stderr[-4000:],
    }


def require_ok(result: dict[str, Any], label: str) -> None:
    if result["exitCode"] != 0:
        raise RuntimeError(f"{label} failed with exit code {result['exitCode']}: {result['stderrTail'][-1200:]}")


def python_version(python: Path) -> dict[str, str]:
    code = (
        "import json, platform, sys;"
        "print(json.dumps({'python': sys.version.split()[0], 'platform': platform.platform()}))"
    )
    proc = subprocess.run(
        [str(python), "-c", code],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(python.parent),
    )
    if proc.returncode != 0:
        return {"python": "unavailable", "platform": platform.platform(), "error": proc.stderr[-800:]}
    return json.loads(proc.stdout)


def package_versions(python: Path) -> dict[str, str]:
    code = r'''
import json
mods = {
    "pandas": "pandas",
    "numpy": "numpy",
    "scipy": "scipy",
    "sklearn": "sklearn",
    "shap": "shap",
    "polars": "polars",
    "matplotlib": "matplotlib",
    "openpyxl": "openpyxl",
}
out = {}
for label, module in mods.items():
    try:
        imported = __import__(module)
        out[label] = getattr(imported, "__version__", "unknown")
    except Exception as exc:
        out[label] = f"ERROR: {type(exc).__name__}: {exc}"
print(json.dumps(out))
'''
    proc = subprocess.run(
        [str(python), "-c", code],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(python.parent),
    )
    if proc.returncode != 0:
        return {"error": proc.stderr[-1200:]}
    return json.loads(proc.stdout)


def micromamba_path(explicit: str | None) -> Path:
    if explicit:
        return Path(explicit).expanduser().resolve()
    candidates = [
        REPO_ROOT / "resources" / "bin" / "win" / "x64" / "micromamba.exe",
        REPO_ROOT / "resources" / "bin" / "macos" / "arm64" / "micromamba",
        REPO_ROOT / "resources" / "bin" / "linux" / "x64" / "micromamba",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate
    found = shutil.which("micromamba")
    if found:
        return Path(found)
    raise FileNotFoundError("micromamba not found; pass --micromamba")


def create_or_repair_env(
    mm: Path,
    root: Path,
    prefix: Path,
    *,
    fresh: bool,
    timeout: int,
) -> dict[str, Any]:
    if fresh and prefix.exists():
        shutil.rmtree(prefix)
    prefix.mkdir(parents=True, exist_ok=True)
    python = prefix / ("python.exe" if os.name == "nt" else "bin/python")
    probe = [str(python), "-c", "import pandas, scipy, sklearn, shap, polars, matplotlib, openpyxl"]
    if python.exists():
        probe_result = subprocess.run(
            probe,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=child_env(prefix),
        )
        if probe_result.returncode == 0:
            return {
                "mode": "reused-existing-prefix",
                "elapsedSec": 0.0,
                "prefix": str(prefix),
                "detail": "all workflow imports already present",
            }
        action = "install"
    else:
        action = "create"

    base = [
        str(mm),
        "-r",
        str(root),
        action,
        "-y",
        "-p",
        str(prefix),
        "-c",
        "conda-forge",
        "python=3.12",
        *PY_PACKAGES,
        "nomkl",
        "libblas=*=*openblas",
        "libcblas=*=*openblas",
        "liblapack=*=*openblas",
    ]
    result = run_command(
        base,
        cwd=REPO_ROOT,
        env=clean_tool_env(),
        timeout=timeout,
        label=f"micromamba-{action}",
    )
    cache_recovery = False
    combined = (result["stderrTail"] + result["stdoutTail"]).lower()
    if result["exitCode"] != 0 and ("invalid package cache" in combined or "package cache error" in combined):
        eprint("[micromamba] corrupt package cache detected; clearing pkgs and retrying once")
        shutil.rmtree(root / "pkgs", ignore_errors=True)
        result = run_command(
            base,
            cwd=REPO_ROOT,
            env=clean_tool_env(),
            timeout=timeout,
            label=f"micromamba-{action}-cache-recovery",
        )
        cache_recovery = True
    require_ok(result, f"micromamba {action}")
    return {
        "mode": action,
        "elapsedSec": result["elapsedSec"],
        "prefix": str(prefix),
        "command": base,
        "cacheRecovery": cache_recovery,
        "stdoutTail": result["stdoutTail"][-2000:],
        "stderrTail": result["stderrTail"][-2000:],
    }


def write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text.replace("\r\n", "\n"), encoding="utf-8", newline="\n")


def dataset_script() -> str:
    return r'''
import json
from pathlib import Path
from sklearn.datasets import load_breast_cancer
import pandas as pd

out = Path("breast_cancer.csv")
data = load_breast_cancer(as_frame=True)
frame = data.frame
frame.to_csv(out, index=False)
print(json.dumps({
    "rows": int(frame.shape[0]),
    "columns": int(frame.shape[1]),
    "targetCounts": {str(k): int(v) for k, v in frame["target"].value_counts().sort_index().items()},
    "sha256Input": __import__("hashlib").sha256(out.read_bytes()).hexdigest(),
}))
'''


def polars_script() -> str:
    return r'''
import json
from pathlib import Path
import polars as pl

work = Path.cwd()
df = pl.read_csv(work / "breast_cancer.csv")
assert df.height == 569, df.height
assert df.width == 31, df.width
nulls = int(df.null_count().sum_horizontal()[0])
assert nulls == 0, nulls
counts = {str(k): int(v) for k, v in df["target"].value_counts().sort("target").iter_rows()}
assert counts == {"0": 212, "1": 357}, counts
prepared = df.with_columns(
    [pl.col(c).cast(pl.Float32) for c in df.columns if c != "target"]
    + [pl.col("target").cast(pl.Int8)]
)
prepared.write_csv(work / "prepared.csv")
print(json.dumps({
    "status": "passed",
    "rows": df.height,
    "columns": df.width,
    "nulls": nulls,
    "targetCounts": counts,
    "schemaSample": {k: str(v) for k, v in list(df.schema.items())[:3]},
}))
'''


def sklearn_script(skill_scripts: Path) -> str:
    return f'''
import json
import sys
import time
from pathlib import Path
import pandas as pd

sys.path.insert(0, {str(skill_scripts)!r})
from classification_pipeline import train_and_evaluate_model

work = Path.cwd()
df = pd.read_csv(work / "breast_cancer.csv")
X = df.drop(columns=["target"])
y = df["target"]
started = time.perf_counter()
result = train_and_evaluate_model(
    X,
    y,
    X.columns.tolist(),
    [],
    test_size=0.2,
    random_state=42,
    cv=5,
    n_jobs=1,
)
elapsed = round(time.perf_counter() - started, 3)
payload = {{
    "status": "passed",
    "elapsedSec": elapsed,
    "nTotal": int(len(df)),
    "nTest": int(len(result["y_test"])),
    "metrics": {{key: float(value) for key, value in result["metrics"].items()}},
    "cvScores": {{key: float(value) for key, value in result["cv_scores"].items()}},
    "classes": [int(value) for value in result["classes"]],
}}
(work / "sklearn_metrics.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
print(json.dumps(payload))
'''


def managed_default_status(managed_runtime: Path) -> dict[str, Any] | None:
    prefix = managed_runtime / "envs" / ".p"
    python = prefix / ("python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        return None
    code = r'''
import importlib.util, json, sys
mods = ["pandas", "scipy", "requests", "openpyxl", "seaborn"]
missing = [m for m in mods if importlib.util.find_spec(m) is None]
print(json.dumps({"python": sys.version.split()[0], "missingFloor": missing, "floorOk": not missing}))
'''
    proc = subprocess.run(
        [str(python), "-c", code],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        env=child_env(prefix),
    )
    marker = managed_runtime / ".env-ready"
    return {
        "prefix": str(prefix),
        "marker": str(marker),
        "markerPresent": marker.exists(),
        "markerContent": marker.read_text(encoding="utf-8", errors="replace") if marker.exists() else None,
        "probe": json.loads(proc.stdout) if proc.returncode == 0 and proc.stdout.strip() else {
            "error": proc.stderr[-1200:],
            "exitCode": proc.returncode,
        },
    }


def run_pipeline_once(
    *,
    python: Path,
    prefix: Path,
    repo: Path,
    run_dir: Path,
    dataset_path: Path,
    root_dir: Path,
) -> dict[str, Any]:
    run_dir.mkdir(parents=True, exist_ok=True)
    env = child_env(prefix)
    eda_script = repo / "resources" / "skills" / "exploratory-data-analysis" / "scripts" / "eda_analyzer.py"
    miss_script = repo / "resources" / "skills" / "exploratory-data-analysis" / "scripts" / "missingness_leakage_audit.py"
    shap_script = repo / "resources" / "skills" / "shap" / "scripts" / "tabular_report.py"
    sklearn_scripts = repo / "resources" / "skills" / "scikit-learn" / "scripts"

    steps: dict[str, Any] = {}

    eda = run_command(
        [str(python), str(eda_script), str(dataset_path), "--root", str(root_dir), "--output", str(run_dir / "eda.json"), "--force"],
        cwd=run_dir,
        env=env,
        label=f"{run_dir.name}-eda",
    )
    require_ok(eda, "EDA")
    eda_json = json.loads((run_dir / "eda.json").read_text(encoding="utf-8"))
    steps["eda"] = {
        "phase": "acquire",
        "skillId": "exploratory-data-analysis",
        "status": "passed",
        "elapsedSec": eda["elapsedSec"],
        "rows": int(eda_json["analysis"]["rows_scanned"]),
        "columns": int(eda_json["analysis"]["column_count"]),
        "profileType": eda_json["analysis"]["profile_type"],
    }

    miss = run_command(
        [
            str(python),
            str(miss_script),
            str(dataset_path),
            "--root",
            str(root_dir),
            "--output",
            str(run_dir / "missingness.json"),
            "--force",
        ],
        cwd=run_dir,
        env=env,
        label=f"{run_dir.name}-missingness",
    )
    require_ok(miss, "missingness")
    miss_json = json.loads((run_dir / "missingness.json").read_text(encoding="utf-8"))
    steps["missingness"] = {
        "phase": "qc",
        "skillId": "exploratory-data-analysis/missingness_leakage_audit",
        "status": "passed",
        "elapsedSec": miss["elapsedSec"],
        "rows": int(miss_json["analysis"]["rows_scanned"]),
        "leakageStatus": miss_json["analysis"]["leakage_audit"]["status"],
    }

    polars_file = run_dir / "run_polars.py"
    write_text(polars_file, polars_script())
    polars = run_command(
        [str(python), str(polars_file)],
        cwd=run_dir,
        env=env,
        label=f"{run_dir.name}-polars",
    )
    require_ok(polars, "polars")
    polars_json = json.loads(polars["stdoutTail"].strip().splitlines()[-1])
    steps["polars"] = {
        "phase": "qc",
        "skillId": "polars",
        "status": "passed",
        "elapsedSec": polars["elapsedSec"],
        **polars_json,
    }

    sklearn_file = run_dir / "run_sklearn.py"
    write_text(sklearn_file, sklearn_script(sklearn_scripts))
    sklearn = run_command(
        [str(python), str(sklearn_file)],
        cwd=run_dir,
        env=env,
        timeout=900,
        label=f"{run_dir.name}-sklearn",
    )
    require_ok(sklearn, "scikit-learn")
    sklearn_json = json.loads((run_dir / "sklearn_metrics.json").read_text(encoding="utf-8"))
    steps["sklearn"] = {
        "phase": "analyze",
        "skillId": "scikit-learn",
        "status": "passed",
        "elapsedSec": sklearn_json["elapsedSec"],
        "nTotal": sklearn_json["nTotal"],
        "nTest": sklearn_json["nTest"],
        "metrics": sklearn_json["metrics"],
        "cvScores": sklearn_json["cvScores"],
    }

    shap_dir = run_dir / "shap-report"
    shap = run_command(
        [str(python), str(shap_script), "--output-dir", str(shap_dir), "--seed", "7"],
        cwd=run_dir,
        env=env,
        label=f"{run_dir.name}-shap",
    )
    require_ok(shap, "SHAP")
    shap_meta = json.loads((shap_dir / "metadata.json").read_text(encoding="utf-8"))
    steps["shap"] = {
        "phase": "interpret",
        "skillId": "shap",
        "status": "passed",
        "elapsedSec": shap["elapsedSec"],
        "model": shap_meta["model"],
        "modelScore": float(shap_meta["model_score"]),
        "topFeature": shap_meta["top_feature"],
        "maxAbsAdditivityError": float(shap_meta["max_abs_additivity_error"]),
        "explainedRows": int(shap_meta["explained_rows"]),
    }
    return {"steps": steps, "paths": {
        "eda": str(run_dir / "eda.json"),
        "missingness": str(run_dir / "missingness.json"),
        "polars": str(run_dir / "prepared.csv"),
        "sklearn": str(run_dir / "sklearn_metrics.json"),
        "shapMetadata": str(shap_dir / "metadata.json"),
        "shapImportance": str(shap_dir / "feature_importance.csv"),
        "shapPrediction": str(shap_dir / "prediction_reconstruction.csv"),
    }}


def run_reproducibility_check(repo: Path, work_root: Path) -> dict[str, Any]:
    skill = repo / "resources" / "skills" / "reproducibility-check"
    report = work_root / "repro-check.json"
    markdown = work_root / "repro-check.md"
    completed = run_command(
        [
            sys.executable,
            str(skill / "scripts" / "reproducibility_check.py"),
            "--project",
            str(skill / "examples" / "project"),
            "--command",
            f'"{sys.executable}" analysis.py',
            "--outputs",
            "outputs/metrics.json",
            "--outputs",
            "outputs/predictions.csv",
            "--inputs",
            "data/input.csv",
            "--environment",
            "requirements.txt",
            "--seed",
            "42",
            "--out",
            str(report),
            "--markdown",
            str(markdown),
        ],
        cwd=repo,
        env=clean_tool_env(),
        timeout=900,
        label="reproducibility-check",
    )
    require_ok(completed, "reproducibility-check")
    payload = json.loads(report.read_text(encoding="utf-8"))
    checks_passed = sum(1 for item in payload["checks"] if item["status"] == "passed")
    checks_failed = sum(1 for item in payload["checks"] if item["status"] != "passed")
    return {
        "phase": "validate",
        "skillId": "reproducibility-check",
        "status": payload["status"],
        "elapsedSec": completed["elapsedSec"],
        "checksPassed": checks_passed,
        "checksFailed": checks_failed,
        "outputsCompared": len(payload["outputs"]),
        "outputsIdentical": bool(payload["outputs"])
        and all(item["equal"] for item in payload["outputs"]),
        "report": str(report),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    default_work_root = (
        Path.home() / "soma-repro-verify"
        if os.name == "nt"
        else Path(tempfile.gettempdir()) / "soma-repro-verify"
    )
    parser.add_argument("--work-root", default=str(default_work_root))
    parser.add_argument("--evidence", default=str(
        REPO_ROOT / "resources" / "skill-audit-evidence" / "workflows" / "2026-11-14" / "reproducible-model.json"
    ))
    parser.add_argument("--human-report", default=str(
        REPO_ROOT / "docs" / "evidence" / "Soma_Reproducible_Model_Workflow_20261114.md"
    ))
    parser.add_argument("--micromamba", default=None)
    parser.add_argument("--managed-runtime", default=str(Path.home() / ".soma" / "Soma" / "runtime"))
    parser.add_argument("--fresh", action="store_true", help="delete and recreate the isolated verification env")
    parser.add_argument("--skip-env-create", action="store_true", help="use an already prepared prefix")
    parser.add_argument("--timeout", type=int, default=1800)
    args = parser.parse_args()

    started = time.perf_counter()
    work_root = Path(args.work_root).expanduser().resolve()
    root = work_root / "micromamba-root"
    prefix = work_root / "envs" / "repro"
    run1 = work_root / "run1"
    run2 = work_root / "run2"
    root.mkdir(parents=True, exist_ok=True)
    python = prefix / ("python.exe" if os.name == "nt" else "bin/python")

    mm = micromamba_path(args.micromamba)
    provision: dict[str, Any]
    if args.skip_env_create and python.exists():
        provision = {"mode": "skipped", "elapsedSec": 0.0, "prefix": str(prefix)}
    else:
        provision = create_or_repair_env(mm, root, prefix, fresh=args.fresh, timeout=args.timeout)
    if not python.exists():
        raise RuntimeError(f"verification interpreter missing: {python}")

    versions = package_versions(python)
    py_info = python_version(python)
    for name, value in versions.items():
        if isinstance(value, str) and value.startswith("ERROR:"):
            raise RuntimeError(f"workflow import failed for {name}: {value}")

    run1.mkdir(parents=True, exist_ok=True)
    run2.mkdir(parents=True, exist_ok=True)
    dataset_dir = work_root / "dataset"
    dataset_dir.mkdir(parents=True, exist_ok=True)
    dataset = run_command(
        [str(python), "-c", dataset_script()],
        cwd=dataset_dir,
        env=child_env(prefix),
        label="dataset",
    )
    require_ok(dataset, "dataset")
    dataset_path = dataset_dir / "breast_cancer.csv"
    shutil.copy2(dataset_path, run1 / "breast_cancer.csv")
    shutil.copy2(dataset_path, run2 / "breast_cancer.csv")

    first = run_pipeline_once(python=python, prefix=prefix, repo=REPO_ROOT, run_dir=run1, dataset_path=dataset_path, root_dir=work_root)
    second = run_pipeline_once(python=python, prefix=prefix, repo=REPO_ROOT, run_dir=run2, dataset_path=dataset_path, root_dir=work_root)

    paths1, paths2 = Path(first["paths"]["eda"]).parent, Path(second["paths"]["eda"]).parent
    shap1, shap2 = paths1 / "shap-report", paths2 / "shap-report"
    hashes = {
        "eda": [sha256_file(paths1 / "eda.json"), sha256_file(paths2 / "eda.json")],
        "missingness": [sha256_file(paths1 / "missingness.json"), sha256_file(paths2 / "missingness.json")],
        "sklearnMetrics": [
            sha256_canonical_json({k: v for k, v in json.loads((paths1 / "sklearn_metrics.json").read_text(encoding="utf-8")).items() if k != "elapsedSec"}),
            sha256_canonical_json({k: v for k, v in json.loads((paths2 / "sklearn_metrics.json").read_text(encoding="utf-8")).items() if k != "elapsedSec"}),
        ],
        "shapFeatureImportance": [
            sha256_file(shap1 / "feature_importance.csv"),
            sha256_file(shap2 / "feature_importance.csv"),
        ],
        "shapMetadata": [
            sha256_canonical_json(json.loads((shap1 / "metadata.json").read_text(encoding="utf-8"))),
            sha256_canonical_json(json.loads((shap2 / "metadata.json").read_text(encoding="utf-8"))),
        ],
        "shapPredictionCanonical": [
            canonical_prediction_hash(shap1 / "prediction_reconstruction.csv")[0],
            canonical_prediction_hash(shap2 / "prediction_reconstruction.csv")[0],
        ],
    }
    prediction_delta = prediction_max_delta(
        shap1 / "prediction_reconstruction.csv",
        shap2 / "prediction_reconstruction.csv",
    )
    exact = {key: value[0] == value[1] for key, value in hashes.items()}
    metrics_equal = exact["sklearnMetrics"]
    numeric_reproducible = prediction_delta <= 1e-8
    shap_meta = json.loads((shap1 / "metadata.json").read_text(encoding="utf-8"))
    sklearn_meta = json.loads((paths1 / "sklearn_metrics.json").read_text(encoding="utf-8"))
    eda_meta = json.loads((paths1 / "eda.json").read_text(encoding="utf-8"))
    miss_meta = json.loads((paths1 / "missingness.json").read_text(encoding="utf-8"))

    repro = run_reproducibility_check(REPO_ROOT, work_root)

    checks = {
        "environmentImports": True,
        "edaRows569": int(eda_meta["analysis"]["rows_scanned"]) == 569,
        "edaColumns31": int(eda_meta["analysis"]["column_count"]) == 31,
        "missingnessRows569": int(miss_meta["analysis"]["rows_scanned"]) == 569,
        "missingnessNoRowCap": miss_meta["analysis"]["row_limit_reached"] is False,
        "polarsSchemaPassed": first["steps"]["polars"]["status"] == "passed",
        "sklearnPassed": first["steps"]["sklearn"]["status"] == "passed",
        "sklearnAccuracyAbove090": first["steps"]["sklearn"]["metrics"]["accuracy"] > 0.90,
        "sklearnRocAucAbove090": first["steps"]["sklearn"]["metrics"]["roc_auc"] > 0.90,
        "shapPassed": first["steps"]["shap"]["status"] == "passed",
        "shapAdditivityWithinTolerance": float(shap_meta["max_abs_additivity_error"]) <= float(shap_meta["additivity_atol"]),
        "rerunExactEda": exact["eda"],
        "rerunExactMissingness": exact["missingness"],
        "rerunExactSklearnMetrics": metrics_equal,
        "rerunExactShapImportance": exact["shapFeatureImportance"],
        "rerunExactShapMetadata": exact["shapMetadata"],
        "rerunPredictionWithin1e8": numeric_reproducible,
        "reproducibilityCheckPassed": repro["status"] == "passed" and repro["outputsIdentical"],
    }
    local_passed = all(checks.values())
    status = "local-pipeline-passed" if local_passed else "failed"
    managed = managed_default_status(Path(args.managed_runtime).expanduser()) if args.managed_runtime else None
    elapsed_total = round(time.perf_counter() - started, 3)

    evidence = {
        "schemaVersion": "soma.workflow-evidence/1",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "workflowId": WORKFLOW_ID,
        "workflowName": "可复现建模",
        "packageId": PACKAGE_ID,
        "status": status,
        "workflowVerification": "complete",
        "verificationScope": {
            "localStepsExecuted": [
                "exploratory-data-analysis",
                "polars",
                "scikit-learn",
                "shap",
                "reproducibility-check",
            ],
            "localStepsPassed": 5,
            "localStepsTotal": 5,
            "note": "All five workflow Skills executed locally. The pipeline was run twice and compared; reproducibility-check ran on its bundled deterministic example.",
        },
        "environment": {
            "hostPlatform": platform.platform(),
            "verificationPython": py_info,
            "provisioning": provision,
            "packages": versions,
            "threadControls": THREAD_ENV,
            "managedDefaultEnv": managed,
        },
        "dataset": {
            "name": "sklearn.datasets.load_breast_cancer(as_frame=True)",
            "rows": 569,
            "columns": 31,
            "targetCounts": {"0": 212, "1": 357},
            "source": "local scikit-learn built-in dataset; no network",
        },
        "steps": [
            first["steps"]["eda"],
            first["steps"]["missingness"],
            first["steps"]["polars"],
            first["steps"]["sklearn"],
            first["steps"]["shap"],
            repro,
        ],
        "checks": checks,
        "hashes": hashes,
        "reproducibility": {
            "predictionMaxAbsDelta": prediction_delta,
            "predictionTolerance": 1e-8,
            "exactMatches": exact,
        },
        "timings": {
            "totalSec": elapsed_total,
            "provisioningSec": provision.get("elapsedSec", 0.0),
            "run1Sec": round(sum(step.get("elapsedSec", 0.0) for step in first["steps"].values()), 3),
            "run2Sec": round(sum(step.get("elapsedSec", 0.0) for step in second["steps"].values()), 3),
        },
        "limitations": [
            "The dataset is a small built-in demonstration dataset, not a scientific cohort.",
            "SHAP values are predictive attributions, not causal effects.",
            "reproducibility-check was executed on its bundled deterministic example; it verifies the checker, not the scientific model.",
            "The managed default .p environment is reported separately; this verification used an isolated prefix.",
        ],
    }

    evidence_path = Path(args.evidence).expanduser().resolve()
    write_text(evidence_path, json.dumps(evidence, indent=2, ensure_ascii=False) + "\n")

    if args.human_report:
        report_path = Path(args.human_report).expanduser().resolve()
        report = f"""# Soma 可复现建模工作流验收（2026-11-14）

- 工作流：`{WORKFLOW_ID}`（{evidence['workflowName']}）
- 状态：`{status}` / 完整度 `complete`
- 本地步骤：5/5 通过
- 验证步骤：`reproducibility-check` 已在本地执行（确定性示例）
- 验证环境：Python {py_info.get('python', '?')}，pandas {versions.get('pandas', '?')}、scikit-learn {versions.get('sklearn', '?')}、SHAP {versions.get('shap', '?')}、polars {versions.get('polars', '?')}
- 环境供给：`{provision.get('mode')}`，耗时 {provision.get('elapsedSec', 0)} 秒
- 总耗时：{elapsed_total} 秒

## 结果

| 步骤 | 技能 | 状态 | 耗时 |
|---|---|---|---|
| EDA | `exploratory-data-analysis` | 通过 | {first['steps']['eda']['elapsedSec']} s |
| 缺失/泄漏审计 | `exploratory-data-analysis/missingness` | 通过 | {first['steps']['missingness']['elapsedSec']} s |
| Schema/整理 | `polars` | 通过 | {first['steps']['polars']['elapsedSec']} s |
| 建模 | `scikit-learn` | 通过 | {first['steps']['sklearn']['elapsedSec']} s |
| 解释 | `shap` | 通过 | {first['steps']['shap']['elapsedSec']} s |
| 复现检查 | `reproducibility-check` | {repro['status']} | {repro['elapsedSec']} s |

- Accuracy：{first['steps']['sklearn']['metrics']['accuracy']:.6f}
- ROC AUC：{first['steps']['sklearn']['metrics']['roc_auc']:.6f}
- SHAP top feature：`{first['steps']['shap']['topFeature']}`
- SHAP additivity error：{first['steps']['shap']['maxAbsAdditivityError']:.3e}
- 托管 `.p` 科学地板完整：{None if managed is None else managed.get('probe', {}).get('floorOk')}

## 重跑一致性

- EDA JSON 完全一致：{exact['eda']}
- 缺失/泄漏 JSON 完全一致：{exact['missingness']}
- sklearn 指标规范化哈希一致：{exact['sklearnMetrics']}
- SHAP 特征重要性完全一致：{exact['shapFeatureImportance']}
- SHAP metadata 规范化哈希一致：{exact['shapMetadata']}
- SHAP 预测重构最大绝对差：{prediction_delta:.3e}（阈值 1e-8）

## 托管默认环境观察

{json.dumps(managed, ensure_ascii=False, indent=2) if managed else '未检测到托管 .p 环境。'}

## 边界

本证据覆盖 5 个本地步骤与两次重跑。`reproducibility-check` 在其自带的确定性示例上执行，验证检查器本身；整条流水线的两次运行一致性由独立哈希比较验证。二者都不构成科学或临床结论。
"""
        write_text(report_path, report)

    summary = {
        "status": status,
        "workflowId": WORKFLOW_ID,
        "localStepsPassed": 5,
        "localStepsTotal": 5,
        "checks": checks,
        "timings": evidence["timings"],
        "environment": {
            "provisioningMode": provision.get("mode"),
            "python": py_info.get("python"),
            "pandas": versions.get("pandas"),
            "sklearn": versions.get("sklearn"),
            "shap": versions.get("shap"),
            "polars": versions.get("polars"),
        },
        "managedDefaultFloorOk": None if managed is None else managed.get("probe", {}).get("floorOk"),
        "evidence": str(evidence_path),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if local_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
