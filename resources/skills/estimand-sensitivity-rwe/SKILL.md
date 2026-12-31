---
name: estimand-sensitivity-rwe
description: "把 ICH E9(R1) estimand 五要素落到 RWE 分析，设计 intercurrent event 处理与定量偏倚分析。"
license: Apache-2.0
compatibility: "Requires R>=4.3, survival, EValue. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "survival", "EValue"]
    inputs: ["protocol", "事件定义", "分析数据集"]
    outputs: ["estimand 表", "敏感性分析结果", "E-value"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id estimand-sensitivity-rwe"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ICH E9(R1)"
        url: "https://www.ich.org/page/efficacy-guidelines"
        license: "public-domain"
      - name: "EValue"
        url: "https://cran.r-project.org/package=EValue"
        license: "GPL-2.0"
---

# RWE estimand 与敏感性分析

## 适用范围

把 ICH E9(R1) estimand 五要素落到 RWE 分析，设计 intercurrent event 处理与定量偏倚分析。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | protocol；事件定义；分析数据集 |
| 输出 | estimand 表；敏感性分析结果；E-value |

## 工作流

1. 写 treatment、population、variable、intercurrent event、population-level summary 五要素。
2. 为每个 intercurrent event 选 strategy：treatment policy、hypothetical、composite、while-on-treatment。
3. 主分析只对应一个 estimand，敏感性分析对应替代假设。
4. 用 E-value 与负对照量化未测混杂。
5. 在报告中区分估计目标与统计方法。

## 可执行命令

```bash
Rscript scripts/estimand_table.R --protocol protocol.md --out estimand.csv
Rscript scripts/evalue.R --estimate 0.72 --ci 0.55,0.94 --out evalue.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个 intercurrent event 有处理策略
- 主分析与敏感性分析不混报
- E-value 解释与效应尺度一致

## 常见错误

- 不要把所有删失都当成同一种 intercurrent event
- 不要用敏感性分析替代主分析

## 上游与许可

- ICH E9(R1): https://www.ich.org/page/efficacy-guidelines (public-domain)
- EValue: https://cran.r-project.org/package=EValue (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
