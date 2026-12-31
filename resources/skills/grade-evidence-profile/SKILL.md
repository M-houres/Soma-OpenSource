---
name: grade-evidence-profile
description: "从研究设计起步，按风险偏倚、不一致、间接性、不精确与发表偏倚降级，给出证据确定性。"
license: Apache-2.0
compatibility: "Requires R>=4.3 and jsonlite. DOCX output additionally requires officer."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "jsonlite"]
    inputs: ["结局清单", "研究特征", "效应估计"]
    outputs: ["GRADE 表", "确定性等级", "降级理由"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id grade-evidence-profile"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "GRADE"
        url: "https://www.gradeworkinggroup.org/"
        license: "CC-BY-4.0"
---

# GRADE 证据分级

## 适用范围

从研究设计起步，按风险偏倚、不一致、间接性、不精确与发表偏倚降级，给出证据确定性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 结局清单；研究特征；效应估计 |
| 输出 | GRADE 表；确定性等级；降级理由 |

## 输入格式

`outcomes.csv` 每个结局一行，至少包含 `outcome` 与 `design`：

- `design`：`RCT`（起始 high）或 `observational` / `cohort` / `case-control`（起始 low）
- 五个降级列：`risk_of_bias`、`inconsistency`、`indirectness`、`imprecision`、`publication_bias`
  - 取值：`none`、`serious`（-1）、`very serious`（-2），或 `0` / `1` / `2`
- 三个升级列：`large_effect`、`dose_response`、`opposing_confounding`
  - 取值：`yes` / `no`、`true` / `false`、`1` / `0`
- 可选：`studies`、`effect`、`ci_low`、`ci_high`、`note`

脚本不会替你做 GRADE 判断；它负责把已记录的判断转成可复核的分数、等级和理由。

## 工作流

1. 按结局而非按研究做分级。
2. 从设计起步（RCT 高、观察性低）。
3. 逐项评估五个降级域与三个升级域。
4. 记录每次降级的理由与证据。
5. 用 Summary of Findings 表呈现。

## 可执行命令

```bash
Rscript scripts/grade.R --outcomes examples/outcomes.csv --out grade.csv
Rscript scripts/sof_table.R --grade grade.csv --out sof.html
```

`grade.R` 按结局输出分级 CSV 和 JSON；`sof_table.R` 默认写 HTML 表，也支持 CSV；DOCX 需要可选的 `officer` 包。
降级不是自动判断：脚本只执行你写入的 `serious` / `very serious` 等级，并保留理由。

## 验收检查

- 按结局分级
- 降级理由可追溯
- 确定性等级与结论一致

## 常见错误

- 不要给整篇综述一个 GRADE 等级
- 不要把低确定性写成无效果

## 上游与许可

- GRADE: https://www.gradeworkinggroup.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14