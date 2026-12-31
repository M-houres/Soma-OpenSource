---
name: sample-size-trial
description: "按主要终点、效应量、变异、脱落率与检验水准计算样本量，给出敏感性场景。"
license: Apache-2.0
compatibility: "Requires R>=4.3, pwr, gsDesign. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "pwr", "gsDesign"]
    inputs: ["主要终点类型", "预期效应量", "alpha/power", "脱落率"]
    outputs: ["样本量计算", "敏感性表", "假设来源"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id sample-size-trial"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "pwr"
        url: "https://cran.r-project.org/package=pwr"
        license: "GPL-2.0"
      - name: "gsDesign"
        url: "https://github.com/keaven/gsDesign"
        license: "GPL-3.0"
---

# 临床试验样本量与把握度

## 适用范围

按主要终点、效应量、变异、脱落率与检验水准计算样本量，给出敏感性场景。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 主要终点类型；预期效应量；alpha/power；脱落率 |
| 输出 | 样本量计算；敏感性表；假设来源 |

## 工作流

1. 先确定主要终点与检验方法。
2. 为效应量、变异与脱落率列出来源与合理范围。
3. 计算基础样本量并做敏感性网格。
4. 考虑期中分析与多重性对样本量的影响。
5. 把假设写进 protocol，不事后调整。

## 可执行命令

```bash
Rscript scripts/sample_size.R --endpoint binary --p1 0.3 --p2 0.2 --alpha 0.05 --power 0.8 --dropout 0.1
Rscript scripts/sample_size_sensitivity.R --scenarios scenarios.csv --out sensitivity.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 效应量有临床依据
- 脱落率有历史数据
- 样本量按主要终点计算

## 常见错误

- 不要用事后效应量反推样本量
- 不要忽略多重性导致的把握度损失

## 上游与许可

- pwr: https://cran.r-project.org/package=pwr (GPL-2.0)
- gsDesign: https://github.com/keaven/gsDesign (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
