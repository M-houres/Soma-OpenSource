---
name: metafor-r
description: "用 metafor 拟合随机效应模型，处理效应尺度、异质性、亚组与敏感性分析。"
license: Apache-2.0
compatibility: "Requires R>=4.3, metafor and jsonlite. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "metafor", "jsonlite"]
    inputs: ["研究级效应与方差", "研究特征", "亚组定义"]
    outputs: ["森林图", "异质性统计", "亚组/敏感性结果"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id metafor-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "metafor"
        url: "https://github.com/wviechtb/metafor"
        license: "GPL-2.0"
---

# metafor 配对/亚组 Meta 分析

## 适用范围

用 metafor 拟合随机效应模型，处理效应尺度、异质性、亚组与敏感性分析。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究级效应与方差；研究特征；亚组定义 |
| 输出 | 森林图；异质性统计；亚组/敏感性结果 |

## 输入格式

`studies.csv` 至少包含 `yi` 与以下之一：

- `vi`：方差
- `se`：标准误
- `ci_lb` + `ci_ub`：95% 置信区间

可选列：`study`、`subgroup`、`moderator`。OR/RR/HR 的 `yi` 必须已经取对数。

## 工作流

1. 统一效应尺度与方向。
2. 选择固定/随机效应并说明理由。
3. 估计 tau2、I2 与预测区间。
4. 做亚组/meta 回归与留一法。
5. 报告发表偏倚与证据确定性。

## 可执行命令

```bash
Rscript scripts/metafor.R --data examples/studies.csv --measure SMD --subgroup subgroup --moderator year --leave-one-out --out meta.rds
Rscript scripts/metafor_forest.R --fit meta.rds --out forest.png
```

`metafor.R` 输出 `.json`（机器可读证据）、`.csv`（研究级权重）和 `.rds`（供森林图脚本读取）。
`metafor_forest.R` 只读取 `metafor.R` 生成的 `.rds`，不会重新拟合模型。

## 验收检查

- 效应方向统一
- 方差/标准误正确
- 异质性与预测区间报告

## 常见错误

- 不要忽略研究内相关
- 不要把 I2 高当成不能合并的唯一理由

## 上游与许可

- metafor: https://github.com/wviechtb/metafor (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14