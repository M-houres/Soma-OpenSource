---
name: "临床预测模型开发"
displayName: "临床预测模型开发"
description: "从建模、EPV、区分度与校准、决策曲线到乐观度校正，完成临床预测/预后模型开发并按 TRIPOD 评审。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1053"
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
      commit: "e596eabbfea92d153eb54de5c6f250ec593a68221933265105b30d352d7ad0c9"
      kind: soma-import
    references: []
  source:
    package: "OpenScience"
    sourceId: "clinical-prediction-model"
---

# 临床预测模型开发

> Soma 云市场技能 · SOMA-SK-1053 · 真实世界证据与临床统计

Most published prediction models are reported with their apparent performance and no interval.
This skill exists to prevent that: it makes the corrected number, the calibration and the
decision curve part of the default output.

## MedResearch Desktop Notebook call

```json
{ "kernelSkillIds": ["clinical-prediction-model"], "code": "print(pred_tripod_checklist())" }
```

Pass the skill ID in `kernelSkillIds`; put the calls in `code`. Call the helpers directly.

## Available helpers

| Helper                                     | Purpose                                                  |
| ------------------------------------------ | -------------------------------------------------------- |
| `pred_logistic(y, x, labels)`              | Logistic model → odds-ratio table + fitted probabilities |
| `pred_roc(y, probability)`                 | AUC, Youden threshold, sens/spec/PPV/NPV                 |
| `pred_threshold_metrics(y, p, threshold)`  | Operating characteristics at a fixed cut                 |
| `pred_calibration(y, probability, n_bins)` | Hosmer-Lemeshow, calibration slope and intercept         |
| `pred_brier(y, probability)`               | Brier score                                              |
| `pred_dca(y, probability, thresholds)`     | Decision-curve net benefit                               |
| `pred_nomogram(terms)`                     | Nomogram point scaling                                   |
| `pred_bootstrap_auc(y, x, labels, n_boot)` | Optimism-corrected AUC                                   |
| `pred_risk_groups(probability, n_groups)`  | Risk stratification by quantile                          |
| `pred_tripod_checklist()`                  | TRIPOD reporting items                                   |

## Workflow

### 1. Decide what the model is for before fitting anything

A diagnostic model predicts the presence of disease now; a prognostic model predicts a future
event; both need the outcome defined with its time horizon and its measurement rule. A model
that predicts "disease" without saying when or how it was measured is not interpretable.

### 2. Fit, and report the odds-ratio table with events per variable

```json
{
  "kernelSkillIds": ["clinical-prediction-model"],
  "code": "fit=pred_logistic(y,[x1,x2],labels=['x1','x2']); print(fit['terms'], fit['metrics'])"
}
```

State the number of events per candidate variable. The usual rule of thumb (at least ten events
per variable) is a floor for avoiding overfitting, not a licence to include everything below it.

### 3. Report discrimination and calibration together

```json
{
  "kernelSkillIds": ["clinical-prediction-model"],
  "code": "print(pred_calibration(y, fit['fitted']))"
}
```

A model can have an excellent AUC and be useless because it is miscalibrated. Report the
calibration plot, the slope (below 1 = too extreme) and the intercept (non-zero = systematic
over- or under-prediction). A Hosmer-Lemeshow p-value alone is not a calibration assessment.

### 4. Show clinical utility, not only statistical performance

```json
{
  "kernelSkillIds": ["clinical-prediction-model"],
  "code": "print(pred_dca(y, fit['fitted'], thresholds=[0.1,0.2,0.3,0.4,0.5]))"
}
```

A model is useful only over the threshold range where its net benefit exceeds both treat-all and
treat-none. Report that range; a model that helps only at implausible thresholds does not help.

### 5. Quote the optimism-corrected performance

```json
{
  "kernelSkillIds": ["clinical-prediction-model"],
  "code": "print(pred_bootstrap_auc(y,[x1,x2],labels=['x1','x2'],n_boot=200))"
}
```

The apparent AUC is optimistic by construction. Quote the bootstrap-corrected value for internal
validation and say clearly that external validation was not performed if it was not.

## Limits to state in the write-up

- Bootstrap correction here is Harrell's optimism method on the AUC; it does not correct the
  calibration slope or the full model, which need the same treatment in a full analysis.
- Missing data are not handled; if any predictor is incomplete, say how it was dealt with.
- Continuous predictors are entered linearly in the point-and-click path; non-linearity must be
  modelled and reported explicitly when present.
- This kernel validates internally. External validation on a separate population is a stronger
  and different claim, and its absence must be stated.

## Minimal invocation

> Load `clinical-prediction-model`. Build a model predicting 30-day readmission from these
> candidate variables: show the odds-ratio table with events per variable, the AUC with the
> Youden cut, the calibration slope/intercept and the Hosmer-Lemeshow test, the decision curve
> over 5%-50% thresholds, and the bootstrap-corrected AUC. Then write the TRIPOD limitations.
