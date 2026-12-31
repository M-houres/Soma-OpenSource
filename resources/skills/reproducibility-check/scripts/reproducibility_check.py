#!/usr/bin/env python3
"""Re-run a project command twice in isolated copies and compare declared outputs.

This is a deterministic, standard-library-only reproducibility check. It verifies
software execution and output identity, not scientific correctness.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

MAX_CAPTURE_BYTES = 64 * 1024
DEFAULT_IGNORES = (".git", ".venv", "venv", "node_modules", "__pycache__", ".pytest_cache", "outputs")
SEED_PATTERNS = (
    "set.seed(",
    "random_state=",
    "random_state =",
    "np.random.seed(",
    "numpy.random.seed(",
    "torch.manual_seed(",
    "tf.random.set_seed(",
    "RNG_SEED",
    "PYTHONHASHSEED",
)
ENVIRONMENT_CANDIDATES = (
    "requirements.txt",
    "environment.yml",
    "environment.yaml",
    "renv.lock",
    "pyproject.toml",
    "Pipfile.lock",
    "package-lock.json",
)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run a project command twice in isolated copies and compare declared outputs."
    )
    parser.add_argument("--project", required=True, help="Project directory to check")
    parser.add_argument("--command", required=True, help="Command to run, quoted as one argument")
    parser.add_argument(
        "--outputs",
        action="append",
        required=True,
        help="Output path relative to the project; repeat for multiple outputs",
    )
    parser.add_argument(
        "--inputs",
        action="append",
        default=[],
        help="Input path relative to the project; repeat for multiple inputs",
    )
    parser.add_argument(
        "--environment",
        action="append",
        default=[],
        help="Environment/lock file relative to the project; auto-detected when omitted",
    )
    parser.add_argument("--seed", type=int, help="Seed exported as PYTHONHASHSEED for every run")
    parser.add_argument("--runs", type=int, default=2, help="Number of runs (default: 2, minimum: 2)")
    parser.add_argument("--timeout", type=int, default=600, help="Per-run timeout in seconds")
    parser.add_argument("--out", required=True, help="JSON report path")
    parser.add_argument("--markdown", help="Optional Markdown report path")
    return parser.parse_args()


def safe_relative(root: Path, value: str) -> Path:
    candidate = (root / value).resolve()
    root_resolved = root.resolve()
    try:
        candidate.relative_to(root_resolved)
    except ValueError as error:
        raise SystemExit(f"Path escapes the project: {value}") from error
    return candidate


def detect_environment(project: Path) -> list[str]:
    return [name for name in ENVIRONMENT_CANDIDATES if (project / name).is_file()]


def detect_seed(project: Path) -> tuple[bool, list[str]]:
    hits: list[str] = []
    for path in project.rglob("*"):
        if not path.is_file() or path.stat().st_size > 1024 * 1024:
            continue
        if any(part in DEFAULT_IGNORES for part in path.parts):
            continue
        if path.suffix.lower() not in {".py", ".r", ".rmd", ".ipynb", ".sh", ".jl", ".m", ".toml", ".yaml", ".yml"}:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for pattern in SEED_PATTERNS:
            if pattern in text:
                hits.append(f"{path.relative_to(project)}: {pattern}")
                break
    return bool(hits), hits


def copy_project(project: Path, destination: Path) -> None:
    shutil.copytree(project, destination, ignore=shutil.ignore_patterns(*DEFAULT_IGNORES))


def build_argv(command: str) -> list[str]:
    argv = shlex.split(command, posix=False)
    if not argv:
        raise SystemExit("Command is empty.")
    first = Path(argv[0]).name.lower()
    if first in {"python", "python3", "py"}:
        argv[0] = sys.executable
    return [token.strip('"') for token in argv]


def run_once(
    project: Path,
    argv: list[str],
    outputs: list[str],
    seed: int | None,
    timeout: int,
    run_index: int,
) -> dict:
    working = Path(tempfile.mkdtemp(prefix=f"soma-repro-run{run_index}-"))
    try:
        copy_project(project, working / "project")
        run_root = working / "project"
        env = os.environ.copy()
        env["SOMA_REPRO_RUN"] = str(run_index)
        if seed is not None:
            env["PYTHONHASHSEED"] = str(seed)
        completed = subprocess.run(
            argv,
            cwd=run_root,
            env=env,
            capture_output=True,
            text=True,
            errors="replace",
            timeout=timeout,
        )
        output_records = []
        missing = []
        for relative in outputs:
            path = safe_relative(run_root, relative)
            if not path.is_file():
                missing.append(relative)
                continue
            output_records.append(
                {
                    "path": relative,
                    "bytes": path.stat().st_size,
                    "sha256": sha256_file(path),
                }
            )
        stdout = completed.stdout or ""
        stderr = completed.stderr or ""
        return {
            "returncode": completed.returncode,
            "stdout_sha256": sha256_bytes(stdout.encode("utf-8")),
            "stdout_tail": stdout[-4000:],
            "stderr_tail": stderr[-4000:],
            "outputs": output_records,
            "missing": missing,
        }
    finally:
        shutil.rmtree(working, ignore_errors=True)


def write_markdown(path: Path, report: dict) -> None:
    lines = [
        "# Reproducibility check",
        "",
        f"- Status: `{report['status']}`",
        f"- Project: `{report['project']}`",
        f"- Command: `{report['command']}`",
        f"- Runs: {report['runs']}",
        f"- Seed: {report.get('seed') if report.get('seed') is not None else 'not declared'}",
        "",
        "## Checks",
        "",
    ]
    for check in report["checks"]:
        lines.append(f"- `{check['status']}` {check['id']}: {check['detail']}")
    if report["warnings"]:
        lines.extend(["", "## Warnings", ""])
        for warning in report["warnings"]:
            lines.append(f"- {warning}")
    lines.extend(["", "## Outputs", ""])
    for output in report["outputs"]:
        equality = "equal" if output["equal"] else "different"
        lines.append(f"- `{output['path']}`: {equality} ({output['sha256']})")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    args = parse_args()
    project = Path(args.project).expanduser().resolve()
    report_path = Path(args.out).expanduser().resolve()
    checks: list[dict] = []
    warnings: list[str] = []

    def check(identifier: str, passed: bool, detail: str) -> None:
        checks.append({"id": identifier, "status": "passed" if passed else "failed", "detail": detail})

    check("project_exists", project.is_dir(), str(project))
    if not project.is_dir():
        return finish(report_path, args, project, checks, warnings, [], [])

    argv = build_argv(args.command)
    check("command_nonempty", bool(argv), " ".join(argv))
    if not argv:
        return finish(report_path, args, project, checks, warnings, [], [])

    seed = args.seed
    seed_found, seed_hits = detect_seed(project)
    if seed is not None:
        check("seed_declared", True, f"seed={seed} exported as PYTHONHASHSEED")
    elif seed_found:
        check("seed_declared", True, "; ".join(seed_hits[:5]))
    else:
        check("seed_declared", True, "no randomness detected; no seed required")
        warnings.append("No seed declaration found; only valid if the analysis has no stochastic step.")

    inputs = []
    for relative in args.inputs:
        path = safe_relative(project, relative)
        if path.is_file():
            inputs.append({"path": relative, "bytes": path.stat().st_size, "sha256": sha256_file(path)})
        else:
            inputs.append({"path": relative, "error": "missing"})
    check("inputs_present", all("error" not in item for item in inputs), f"{len(inputs)} declared")

    environment_names = args.environment or detect_environment(project)
    environment = []
    for relative in environment_names:
        path = safe_relative(project, relative)
        if path.is_file():
            environment.append({"path": relative, "bytes": path.stat().st_size, "sha256": sha256_file(path)})
        else:
            environment.append({"path": relative, "error": "missing"})
    check("environment_present", bool(environment) and all("error" not in item for item in environment), f"{len(environment)} lock file(s)")
    if not environment:
        warnings.append("No environment/lock file found; record the runtime outside the repository.")

    outputs = [value for value in args.outputs if value.strip()]
    check("outputs_declared", bool(outputs), f"{len(outputs)} declared")
    if not outputs:
        return finish(report_path, args, project, checks, warnings, inputs, environment)

    runs = []
    for index in range(1, max(2, args.runs) + 1):
        try:
            runs.append(
                run_once(project, argv, outputs, seed, args.timeout, index)
            )
        except subprocess.TimeoutExpired:
            checks.append({"id": f"run_{index}", "status": "failed", "detail": "timeout"})
            return finish(report_path, args, project, checks, warnings, inputs, environment, runs)
        except OSError as error:
            checks.append({"id": f"run_{index}", "status": "failed", "detail": str(error)})
            return finish(report_path, args, project, checks, warnings, inputs, environment, runs)

    for index, run in enumerate(runs, start=1):
        check(
            f"run_{index}_exit",
            run["returncode"] == 0,
            f"returncode={run['returncode']}",
        )
        check(
            f"run_{index}_outputs",
            not run["missing"],
            "missing: " + ", ".join(run["missing"]) if run["missing"] else "all declared outputs written",
        )

    compared = []
    for relative in outputs:
        hashes = []
        for run in runs:
            match = next((item for item in run["outputs"] if item["path"] == relative), None)
            hashes.append(match["sha256"] if match else None)
        equal = len(hashes) >= 2 and None not in hashes and len(set(hashes)) == 1
        compared.append({"path": relative, "equal": equal, "sha256": hashes[0] if hashes else None})
    check("outputs_identical", all(item["equal"] for item in compared), f"{len(compared)} output(s)")

    if args.runs > 2:
        warnings.append(f"Requested {args.runs} runs; compared the first two.")

    return finish(report_path, args, project, checks, warnings, inputs, environment, runs, compared)


def finish(
    report_path: Path,
    args: argparse.Namespace,
    project: Path,
    checks: list[dict],
    warnings: list[str],
    inputs: list[dict],
    environment: list[dict],
    runs: list[dict] | None = None,
    compared: list[dict] | None = None,
) -> int:
    runs = runs or []
    compared = compared or []
    failed = any(item["status"] == "failed" for item in checks)
    report = {
        "schemaVersion": 1,
        "skill": "reproducibility-check",
        "generatedAt": now_utc(),
        "status": "failed" if failed else "passed",
        "project": str(project),
        "command": args.command,
        "seed": args.seed,
        "runs": max(2, args.runs),
        "checks": checks,
        "warnings": warnings,
        "inputs": inputs,
        "environment": environment,
        "outputs": compared,
        "runDetails": [
            {
                "returncode": run["returncode"],
                "stdoutSha256": run["stdout_sha256"],
                "stdoutTail": run["stdout_tail"],
                "stderrTail": run["stderr_tail"],
            }
            for run in runs
        ],
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.markdown:
        write_markdown(Path(args.markdown).expanduser().resolve(), report)
    print(json.dumps({"status": report["status"], "checks": len(checks), "outputs": len(compared)}))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())