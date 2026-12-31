---
name: propensity-score-iptw
description: "构建倾向评分、检查重叠与协变量平衡，用 IPTW 或标准化估计 ATE/ATT，并给出稳健方差。"
license: Apache-2.0
compatibility: "Requires R>=4.3, CohortMethod, WeightIt, survey. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "CohortMethod", "WeightIt", "survey"]
    inputs: ["暴露/对照队列", "基线协变量", "结局定义"]
    outputs: ["倾向评分模型", "权重分布", "平衡表", "效应估计与 CI"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id propensity-score-iptw"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "OHDSI CohortMethod"
        url: "https://github.com/OHDSI/CohortMethod"
        license: "Apache-2.0"
      - name: "WeightIt"
        url: "https://cran.r-project.org/package=WeightIt"
        license: "GPL-2.0"
---

# 倾向评分与 IPTW 效应估计

## 适用范围

构建倾向评分、检查重叠与协变量平衡，用 IPTW 或标准化估计 ATE/ATT，并给出稳健方差。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 暴露/对照队列；基线协变量；结局定义 |
| 输出 | 倾向评分模型；权重分布；平衡表；效应估计与 CI |

## 工作流

1. 先写清 target estimand：ATE、ATT 还是 ATE among treated，三者不能混报。
2. 用预先指定的协变量拟合 PS；报告模型、链接函数与缺失处理。
3. 检查重叠：权重截断前后最大值、有效样本量与 Love plot。
4. 用 IPTW 或 g-computation 估计结局，方差用稳健或 bootstrap。
5. 做负对照结局、E-value 与定量偏倚分析。

## 可执行命令

```bash
Rscript scripts/ps_iptw.R --cohort cohorts.csv --exposure exposure --outcome outcome --covariates covariates.json
Rscript scripts/balance_table.R --weights weights.csv --out balance.html
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 所有协变量 SMD 小于 0.1 或说明残余不平衡
- 权重截断规则预先写定
- 负对照结局无异常信号

## 常见错误

- 不要用结局变量筛选协变量
- 不要把倾向评分当作因果识别假设的替代

## 上游与许可

- OHDSI CohortMethod: https://github.com/OHDSI/CohortMethod (Apache-2.0)
- WeightIt: https://cran.r-project.org/package=WeightIt (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
