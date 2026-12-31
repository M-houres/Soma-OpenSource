---
name: "statistical-consistency-check"
description: "Audit a manuscript for internal statistical consistency. Recompute p-values from t, F, chi-square, z and r results with statcheck-style rounding rules, apply GRIM and GRIMMER tests to integer-data means and SDs, and trace reported numbers to analysis output files. Reports inconsistencies and untraced values, never misconduct verdicts."
license: "MIT"
tool_type: "python"
compatibility: "Python 3.10+（仅标准库）；可选 R statcheck/scrutiny 交叉核对；无需联网或凭据。"
metadata:
  version: "1.0"
  last-reviewed: "2026-12-28"
  skill-author: "Kalaris Labs"
  soma:
    phase: validate
    runtime: python
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["Python>=3.10（标准库）"]
    inputs: ["稿件文本（txt/md/tex 或从 PDF 提取的文本）", "分析输出文件（CSV/JSON/LOG，可选）", "整数数据/题型与单双尾信息"]
    outputs: ["p 值不一致与决策错误清单", "GRIM/GRIMMER 检验结果", "数字溯源结果与未检查项"]
    smoke_test: "python scripts/grim_check.py --help"
    workflow_smoke: "not-run"
    last_verified: "2026-12-28"
    upstream:
      repo: KalarisLabs/research-agent-skills
      commit: 84acb5137f649ff827a72b30f7da1c0a45bf37e7
      kind: "upstream-import"
    references: []
---

# Statistical consistency check

Find reported numbers that cannot be right, and numbers that cannot be traced to an output. Recompute with scripts, never by mental arithmetic.

## When to use / when not

- Use before submission to audit your own manuscript, or when reviewing a paper's reported statistics.
- Use to prove each number in a draft appears in a results file.
- Not for running or repairing the analysis: use `statistical-analysis`.
- Not for combining studies: use `meta-analysis`.
- Not for accusing authors: report "inconsistent", "decision error" or "untraced" only; never "fraud".

## Intake

| Input | Why | If missing |
|---|---|---|
| Manuscript text (.txt, .md, .tex; or text extracted from PDF) | source of reported numbers | stop; ask |
| Analysis output files (CSV/JSON/log) | needed for tracing | run steps 1-2 only; say tracing was not done |
| Whether tests were one-tailed | changes recomputed p | ask; default two-tailed and say so |
| Data type of each reported mean (integer / continuous), n, items per scale | GRIM validity | ask; skip GRIM for continuous data |

## Rules

- MUST run the scripts; NEVER recompute p-values or means by hand.
- MUST describe findings as inconsistencies and give the recomputed value with the rounding range used.
- NEVER run GRIM/GRIMMER on continuous data (reaction times, BMI) or on means of non-integer-scored variables (`grim.applicability`).
- NEVER treat a GRIMMER pass as proof: it applies necessary conditions only.
- NEVER treat a match in `trace_numbers.py` as proof the number is the right quantity; check the `how` flags (sign, percent).
- Do not state the behaviour of statcheck, GRIM or GRIMMER from memory; read `references/facts.yaml` and the cited source. If a lookup fails, write `[UNVERIFIED: reason]` and keep going; never fill the gap.

## Verify first

| Fact | Where | How | facts.yaml key |
|---|---|---|---|
| statcheck recompute and rounding behaviour | statcheck README | read "statcheck searches..." | `statcheck.behaviour`, `statcheck.apa_format` |
| GRIM definition and applicability | scrutiny GRIM vignette | read first section | `grim.definition`, `grim.applicability` |
| GRIMMER SD convention (sample SD, n-1) | scrutiny GRIMMER vignette | read "Single cases" | `grimmer.reference_case` |
| R package versions (cross-check only) | CRAN | `Rscript -e 'packageVersion("statcheck")'` | `statcheck.cran_version`, `scrutiny.cran_version` |

## Procedure

Do not stop until step 5 is done.

1. **Recompute p-values.** `python scripts/stats_check.py manuscript.md --json` (add `--one-tailed` only if the paper states it).
   Expect `n_checked`, `n_inconsistent`, `n_decision_errors`, and per result the recomputed p and the p range from the statistic's rounding.
   Exit 3 = no APA-format tests found: say that nothing was checkable, do not say "all consistent".
2. **GRIM and GRIMMER** for each mean (and SD) of integer data: `python scripts/grim_check.py --mean 5.27 --n 43 [--sd 1.20] [--items 3] [--min 1 --max 7] --json`.
   Pass the mean exactly as printed ("5.30" counts two decimals). Use the group n, not the total n. Exit 1 means inconsistent.
3. **Trace numbers.** `python scripts/trace_numbers.py manuscript.md --outputs results/*.csv results/*.json --json`.
   Each untraced number needs an action: find its source, correct it, or list it as "unverified".
4. **Triage each finding** with this table:
   | Finding | Likely cause to check first | Report as |
   |---|---|---|
   | p off by rounding of stat | stat rounded before recomputation | consistent (script already allows this) |
   | inconsistent p, same decision | typo or one-tailed test | inconsistency; ask author about tails |
   | decision error (significance flips) | wrong test statistic or df | decision error; highest priority |
   | GRIM fail | wrong n (missing data), non-integer data, items | inconsistency; ask for n per cell |
   | untraced number | hand-copied from an old run | untraced; request output file |
5. **Report** with the output contract. Include the Not-checked list (tables, figures, non-APA formats, corrected df).

## Verification gate

All three scripts ran on the final manuscript version, and every flagged finding appears in the report with its script output. Max 2 fix-and-rerun loops, then report what still fails. (The Soma package contains the runtime scripts and reference facts; upstream unit tests are not bundled.)

## Output contract

```markdown
## Summary
- p-values checked: <n>; inconsistent: <n>; decision errors: <n> (source: stats_check.py)
- GRIM/GRIMMER: <n tested>, <n inconsistent> (source: grim_check.py; applicable only to integer data)
- Numbers traced: <n traced> / <n total>; untraced: <n> (source: trace_numbers.py)
## Findings
| id | location | reported | recomputed / reason | type | status |
|---|---|---|---|---|---|
## Not checked
- <tables/figures, non-APA formats, corrected df, one-tailed tests if not declared, continuous-data means>
```

Every finding carries a status: verified (script output attached) | unverified | not-applicable.

## Stop and escalate

| Situation | Action |
|---|---|
| Many decision errors in one paper | Report neutrally; recommend the authors check the raw analysis; never speculate about intent. |
| `stats_check.py` finds nothing (exit 3) | Say the text had no APA-style tests; do not claim consistency. |
| Statistics reported only in tables or figures | Say not checked; ask for a text export or the output files. |
| Mean reported for continuous data | Skip GRIM; state why. |
| User wants a misconduct verdict | Decline; provide the factual findings only. |

## Worked example

Input text: `t(28) = 2.20, p = .01` and `mean = 5.27 (n = 43, 1-7 scale item)`. Output: p recomputed 0.0362 (range for rounded t: 0.0358-0.0366); reported .01 is inconsistent, same significance decision at alpha .05, so type "inconsistency". GRIM: 5.27 with n = 43 has no integer sum (226/43 = 5.26, 227/43 = 5.28), so GRIM-inconsistent (matches the scrutiny reference case).

"Cannot do" case: a mean of reaction times (ms) reported to two decimals. Correct output: "GRIM not applicable: continuous data. Status: not-applicable."

## Known traps

- GRIMMER here uses the sample SD (divides by n-1); NumPy's `np.std()` divides by n by default, so an SD computed that way will appear inconsistent (scrutiny docs, 2026-12-22).
- A mean printed as 5.3 may have been 5.30; pass it with the decimals as printed to `--mean`.
- Scale scores averaged over several items have granularity 1/(n x items); pass `--items`.
- Greenhouse-Geisser or Welch-corrected df make recomputation inexact; the script does not detect corrections.

## Related skills

| Skill | Switch when |
|---|---|
| statistical-analysis | the analysis itself must be run or fixed |
| meta-analysis | effect sizes are being pooled |
| citation-verification | references, not numbers, need verification |
| scientific-writing | the manuscript needs restructuring after corrections |
