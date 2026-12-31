---
name: "通用 Meta 分析"
displayName: "通用 Meta 分析"
description: "从 2x2 表、均数和相关系数直接构造效应量，完成固定与随机效应合并、异质性、亚组、发表偏倚和 PRISMA 流量计数。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1057"
    group: "文献与证据综合"
    phase: "analyze"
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
      commit: "48759ba617a2b12eff95dce65ad042cdbc6cfc83f0503fbbfe452397c60047c7"
      kind: soma-import
    references: []
  source:
    package: "OpenScience"
    sourceId: "meta-analysis-suite"
---

# 通用 Meta 分析

> Soma 云市场技能 · SOMA-SK-1057 · 文献与证据综合

This skill covers the quantitative half of a systematic review. It is deliberately explicit
that the _search_, the _risk-of-bias assessment_, and the _certainty-of-evidence (GRADE)_
judgement are separate obligations: pooling well-extracted numbers from badly selected studies
produces a precise, confident, wrong answer.

## MedResearch Desktop Notebook call

Pass the skill ID in `kernelSkillIds` and put the calls in `code`:

```json
{ "kernelSkillIds": ["meta-analysis"], "code": "print([m['measure'] for m in ma_measures()])" }
```

Call the helpers directly. Do not write an import or a discovery step.

## Available helpers

| Helper                                                                 | Purpose                                                |
| ---------------------------------------------------------------------- | ------------------------------------------------------ |
| `ma_measures()`                                                        | Supported effect measures and their pooling scale      |
| `ma_effect_from_2x2(events1, n1, events2, n2, measure, label)`         | OR / RR / RD from a 2x2 table                          |
| `ma_effect_from_means(mean1, sd1, n1, mean2, sd2, n2, measure, label)` | MD or Hedges' g SMD                                    |
| `ma_effect_from_correlation(r, n, label)`                              | Effect from a correlation (Fisher's z)                 |
| `ma_effect(y, se, measure, label)`                                     | Effect from a point estimate + SE                      |
| `ma_pool(effects, method)`                                             | Fixed + random effects pooling (DL / PM / REML)        |
| `ma_exp(res)`                                                          | Exponentiate a log-scale result onto the natural scale |
| `ma_forest_rows(res)`                                                  | Per-study and pooled rows for a forest plot            |
| `ma_leave_one_out(effects)`                                            | Influence of each study on the pooled estimate         |
| `ma_subgroup(effects, groups)`                                         | Within-group pooling + between-group Q test            |
| `ma_meta_regression(effects, moderators)`                              | Weighted meta-regression on moderators                 |
| `ma_egger(effects)`                                                    | Egger's regression test for funnel asymmetry           |
| `ma_funnel_points(res)`                                                | Funnel-plot coordinates                                |
| `ma_heterogeneity_label(i2)`                                           | Plain-language I^2 band                                |
| `ma_report(res)`                                                       | Plain-language summary with the required caveats       |
| `prisma_counts(...)`                                                   | PRISMA flow bookkeeping + balance checks               |

## Workflow

### 1. Prespecify before extracting

Fix, and write down, before any number is pooled: the PICO, the primary effect measure, the
pooling model, the heterogeneity threshold that will trigger subgroup/moderator analysis, and
the planned sensitivity analyses. A decision made after seeing the pooled result is a different
study from the one that was started.

### 2. Build effects from the reported data

Prefer the most adjusted estimate the study reports. Use raw 2x2 counts only when they are
available and the outcome is the one that was randomised (do not turn a per-protocol count into
an intention-to-treat odds ratio).

```json
{
  "kernelSkillIds": ["meta-analysis"],
  "code": "effs=[ma_effect_from_2x2(10,100,20,100,measure='OR',label='A'),ma_effect_from_2x2(12,100,20,100,measure='OR',label='B')]; print(effs)"
}
```

Zero cells need an explicit correction; `ma_effect_from_2x2` refuses to guess:

```json
{
  "kernelSkillIds": ["meta-analysis"],
  "code": "print(ma_effect_from_2x2(0,100,20,100,measure='OR',correction=0.5))"
}
```

### 3. Pool, and report both models

```json
{
  "kernelSkillIds": ["meta-analysis"],
  "code": "res=ma_pool(effs,method='REML'); print(ma_report(res)['text'])"
}
```

`DL`, `PM` and `REML` are all offered. They differ mainly when k is small; state which one was
used in the methods section. The random-effects estimate is the one to interpret whenever I^2 is
more than trivial — the fixed-effect estimate then describes a single common effect the data do
not actually support.

### 4. Look at heterogeneity, not just the p-value

```json
{ "kernelSkillIds": ["meta-analysis"], "code": "print(ma_heterogeneity_label(res['i2']))" }
```

I^2 is the share of variability attributable to between-study differences rather than chance;
it is not a measure of how _much_ the effects differ. Report tau (the between-study SD) on the
effect scale as well, and the 95% prediction interval: it answers "where would the next study
land", which is usually the question the reader actually has.

### 5. Screen for small-study effects, then test structure

```json
{ "kernelSkillIds": ["meta-analysis"], "code": "print(ma_egger(effs))" }
```

A significant Egger intercept is compatible with publication bias, but also with genuine
small-study effects, with the outcome being more common in small trials, and with chance when k
is small. Never write "publication bias was present"; write what the test showed and what it
cannot distinguish. Subgroup and meta-regression results are observational at the study level
and must be labelled as hypothesis-generating unless they were prespecified.

### 6. Report a balanced PRISMA flow

```json
{
  "kernelSkillIds": ["meta-analysis"],
  "code": "print(prisma_counts(identified_db=1000,duplicates_removed=200,screened=800,excluded_screening=650,fulltext_assessed=150,fulltext_excluded={'wrong population':100,'wrong outcome':30},included=20))"
}
```

`prisma_counts` flags any identity that does not balance, so an arithmetic slip in the flow
diagram is caught before submission rather than by a reviewer.

## Limits to state in the write-up

- These estimators assume the extracted effects are independent; multiple arms or multiple
  outcomes from one study need a covariance-aware method this kernel does not provide.
- Egger's test needs roughly ten or more studies to be informative; with fewer, report the
  funnel plot and say the test is underpowered.
- Pooling ratio measures on the log scale assumes a roughly constant relative effect; when the
  event rate is high, an odds ratio is not a risk ratio and the difference matters clinically.
- The kernel does not perform the search, the risk-of-bias assessment, or GRADE. Report them,
  or state that they are missing.

## Minimal invocation

> Load `meta-analysis`. Pool the odds ratios from these seven trials, use REML, show me the
> forest-plot rows, the I^2 and tau, the prediction interval, Egger's test, and a leave-one-out
> table; then tell me what the data cannot support.
