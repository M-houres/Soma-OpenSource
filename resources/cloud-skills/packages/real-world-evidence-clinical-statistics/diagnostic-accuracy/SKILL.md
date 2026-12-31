---
name: "诊断准确性合并分析"
displayName: "诊断准确性合并分析"
description: "构建 2x2 敏感度/特异度面板，随机效应合并诊断准确性，拟合 SROC，并按 STARD 报告。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1054"
    group: "真实世界证据与临床统计"
    phase: "qc"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://github.com/aipoch/openscience-skill-marketplace"
      commit: "0582bf773944a58a67e8636fc43dfec7e5aa45e54e6f99edd4417c69e5d25338"
      kind: soma-import
    references: []
  source:
    package: "OpenScience"
    sourceId: "diagnostic-accuracy"
---

# 诊断准确性合并分析

> Soma 云市场技能 · SOMA-SK-1054 · 真实世界证据与临床统计

Diagnostic accuracy studies fail in predictable ways: they recruit cases and controls separately
(spectrum bias), they use a reference standard that is not independent of the index test
(incorporation bias), and they report a single sensitivity without an interval. This skill keeps
the panel and the pooling honest.

## MedResearch Desktop Notebook call

```json
{ "kernelSkillIds": ["diagnostic-accuracy"], "code": "print(dx_pair(90,10,10,90))" }
```

Pass the skill ID in `kernelSkillIds`; put the calls in `code`. Call the helpers directly.

## Available helpers

| Helper                     | Purpose                                       |
| -------------------------- | --------------------------------------------- |
| `dx_pair(tp, fp, fn, tn)`  | sens, spec, LR+/-, DOR, PPV/NPV, Youden       |
| `dx_pool(studies, method)` | random-effects pooled sensitivity/specificity |
| `dx_sroc_moses(studies)`   | Moses-Littenberg SROC curve and AUC           |
| `dx_roc_auc(y, score)`     | AUC for a continuous score in one study       |
| `dx_stard_checklist()`     | STARD 2015 reporting items                    |

## Workflow

### 1. Build the 2x2 table, and say how the sample was assembled

```json
{ "kernelSkillIds": ["diagnostic-accuracy"], "code": "print(dx_pair(90,10,10,90))" }
```

Whether the sample is a consecutive clinical cohort or a case-control assembly changes what the
numbers mean: from a case-control design the sensitivity and specificity can be estimated (with
spectrum caution) but the predictive values cannot.

### 2. Report sensitivity and specificity together, with intervals

A single accuracy figure is not interpretable without its pair. For each study, report both and
their confidence intervals, and show the 2x2 table. Indeterminate or uninterpretable results must
be accounted for, not silently dropped.

### 3. Pool accuracy with random effects, and interpret the likelihood ratios

```json
{
  "kernelSkillIds": ["diagnostic-accuracy"],
  "code": "print(dx_pool([{'tp':90,'fp':10,'fn':10,'tn':90},{'tp':80,'fp':20,'fn':20,'tn':80},{'tp':85,'fp':15,'fn':15,'tn':85}]))"
}
```

`dx_pool` returns the pooled likelihood ratios, which are the numbers a clinician uses: LR+ above
10 and LR− below 0.1 shift a diagnosis substantially; values near 1 do not move it at all.

### 4. Fit the summary ROC curve when studies use different thresholds

```json
{ "kernelSkillIds": ["diagnostic-accuracy"], "code": "print(dx_sroc_moses(studies))" }
```

The SROC needs studies spread across operating points. When every study used the same threshold
the slope is not identifiable; the helper then falls back to a symmetric curve and says so. An
SROC AUC is not the same quantity as a single-study ROC AUC and must not be cited as though it
were.

## Limits to state in the write-up

- Pooling sensitivity and specificity separately ignores their correlation and understates the
  uncertainty around the pair; a bivariate or HSROC model is the fuller analysis.
- The Moses SROC is a regression-based summary, not a hierarchical model; it is a description of
  the studies, not a prediction for a new setting.
- Transportability is not free: a test's accuracy in a specialist centre is not its accuracy in
  primary care, and prevalence differences change the predictive values.
- This kernel does not handle verification bias or partial verification.

## Minimal invocation

> Load `diagnostic-accuracy`. From these 2x2 tables, give me the per-study accuracy panel, the
> pooled sensitivity and specificity with 95% CIs, the pooled likelihood ratios, the SROC curve
> and its AUC, and a STARD-based list of what is missing from the studies.
