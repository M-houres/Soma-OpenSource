---
name: "NHANES 设计权重分析"
displayName: "NHANES 设计权重分析"
description: "按官方码本构建 NHANES 分析文件，应用复杂抽样权重与设计变量，输出设计基础估计和标准误。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1055"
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
      commit: "98b522f10c03e2b6e769baae7a1c6279caeaa3475f7306be9d157c37c26e0be8"
      kind: soma-import
    references: []
  source:
    package: "OpenScience"
    sourceId: "nhanes-analysis"
---

# NHANES 设计权重分析

> Soma 云市场技能 · SOMA-SK-1055 · 真实世界证据与临床统计

This skill is the medical-survey counterpart to `literature-review`. It covers the part of a
survey study that most often goes wrong: getting the sampling design right.

It does **not** invent data, does not accept data-use agreements, and does not relax the
requirement to check the official codebook. Every number it produces must be reproducible from
the published files.

## MedResearch Desktop Notebook call

Every `notebook_execute` request whose `code` uses a function named in this skill includes this
skill ID:

```json
{ "kernelSkillIds": ["nhanes-analysis"], "code": "print(nhanes_cycles()[0])" }
```

`kernelSkillIds` carries the skill ID; the function calls belong in `code`. Call the functions
directly — do not add an import or a discovery step.

## Available helpers

| Helper                                                              | Purpose                                              |
| ------------------------------------------------------------------- | ---------------------------------------------------- |
| `nhanes_cycles()`                                                   | Supported cycles and their file-name conventions     |
| `nhanes_file_names(file, cycle)`                                    | Official codebook + `.xpt` URLs for a component      |
| `nhanes_codebook_variables(html)`                                   | Parse a codebook page (labels, target, value counts) |
| `nhanes_fetch_text(url)`                                            | Fetch a codebook page                                |
| `nhanes_download(file, cycle, dest_dir)`                            | Download the public `.xpt` file                      |
| `nhanes_read(path)`                                                 | Read `.xpt` into a DataFrame                         |
| `nhanes_merge(frames, how)`                                         | Merge components on `SEQN`                           |
| `nhanes_combined_weight(weights)`                                   | Combine cycle weights for a pooled analysis          |
| `svy_mean(frame, value, weight, psu, strata)`                       | Weighted mean + linearized SE                        |
| `svy_prop(frame, indicator, weight, psu, strata)`                   | Weighted proportion + SE                             |
| `svy_table_one(frame, variables, weight, psu, strata, categorical)` | Weighted Table 1                                     |
| `svy_glm(frame, outcome, predictors, weight, psu, strata, family)`  | Survey-weighted linear/logistic regression           |

## Workflow

### 1. Confirm the question is answerable before touching data

Use the connector first, then the codebook:

```json
{ "kernelSkillIds": ["nhanes-analysis"], "code": "print(nhanes_file_names('DEMO', '2017-2018'))" }
```

Cross-check the concepts in the research question against the registry
(`medical-surveys` → `search_variables`) and then against the real codebook. A variable whose
name you guessed is not a variable that exists.

### 2. Read the codebook, do not assume

```json
{
  "kernelSkillIds": ["nhanes-analysis"],
  "code": "html = nhanes_fetch_text(nhanes_file_names('DEMO','2017-2018')['codebookUrl']); vars_ = nhanes_codebook_variables(html); print([v['name'] for v in vars_][:20])"
}
```

Record for each variable you intend to use: its exact name, its SAS label, its target
population, and — when the codebook publishes a value table — the observed counts. The counts
are the earliest honest evidence about subgroup size. Categories with a handful of observations
cannot support a subgroup claim regardless of how interesting they look.

### 3. Build the analytic file explicitly

- Download only the components the design needs; keep the raw files immutable.
- Merge on `SEQN`. Merging on anything else is a bug.
- Write the inclusion/exclusion flow as code, and report the unweighted N at each step.
- Never drop a participant because a weight is missing without saying so.

### 4. Use the weights, and use the design variables

For a single 2-year cycle the exam weight is `WTMEC2YR` (or `WTINT2YR` for interview-only
components), the strata are `SDMVSTRA`, and the PSUs are `SDMVPSU`.

```json
{
  "kernelSkillIds": ["nhanes-analysis"],
  "code": "print(svy_mean(df, 'BMXBMI', 'WTMEC2YR', 'SDMVPSU', 'SDMVSTRA'))"
}
```

For a pooled analysis, combine weights **before** estimation and state the pooling rule:

```json
{
  "kernelSkillIds": ["nhanes-analysis"],
  "code": "print(nhanes_combined_weight([df_2017['WTMEC2YR'], df_2015['WTMEC2YR']])[:3])"
}
```

`nhanes_combined_weight` implements the equal-duration mean rule only. For cycles of unequal
duration, or when NCHS publishes a specific pooled weight, follow that documentation instead.

### 5. Report design-based uncertainty

Every estimate returned by `svy_mean`, `svy_prop`, `svy_table_one` and `svy_glm` carries a
Taylor-linearized standard error. Report that one. A naive standard error computed as if the
sample were simple random will be too small, sometimes by a large factor, and the resulting
"significance" is an artefact of the analysis, not a finding.

Also report the residual degrees of freedom (`df`) — it is the number of PSUs minus the number
of strata, and it bounds how much subgroup structure the design can support.

### 6. Limits to state in the write-up

- The linearization here is the PSU-level approximation of the full multistage design. It is
  the accepted NHANES practice, not an exact design-based estimator.
- Single-PSU strata contribute no variance information and are skipped; say so if any exist.
- NHANES is not a longitudinal cohort: cross-cycle comparisons are independent samples.
- Estimates apply to the target population defined by the weights, not to the raw sample.

## Minimal invocation

> Load `nhanes-analysis`. Question: is sleep duration associated with depressive symptoms in
> US adults? Confirm the variables and the survey design in the 2017-2018 codebook, build the
> analytic file from `DEMO_J`, `SLQ_J` and `DPQ_J`, then give me a weighted Table 1 and a
> survey-weighted logistic regression of the PHQ-9 depression indicator on sleep duration,
> adjusted for age, sex and BMI. Report design-based standard errors and the residual degrees
> of freedom, and list anything the data cannot support.
