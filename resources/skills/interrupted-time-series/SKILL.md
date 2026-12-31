---
name: interrupted-time-series
description: "估计政策或干预前后的水平变化与斜率变化，处理季节性与自相关。"
license: Apache-2.0
compatibility: "Requires R>=4.3, segmented, nlme. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "segmented", "nlme"]
    inputs: ["等间隔时间序列", "干预时点", "季节性/趋势项"]
    outputs: ["水平/斜率变化估计", "拟合图", "自相关诊断"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id interrupted-time-series"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "segmented"
        url: "https://cran.r-project.org/package=segmented"
        license: "GPL-2.0"
---

# 中断时间序列（ITS）

## 适用范围

估计政策或干预前后的水平变化与斜率变化，处理季节性与自相关。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 等间隔时间序列；干预时点；季节性/趋势项 |
| 输出 | 水平/斜率变化估计；拟合图；自相关诊断 |

## 工作流

1. 确认时间粒度足够覆盖干预前后多个周期。
2. 先画序列并标出干预时点，检查季节性与异常点。
3. 拟合分段回归，报告水平变化、斜率变化与交互。
4. 用 Newey-West 或 ARIMA 残差处理自相关。
5. 做安慰剂干预时点与留一法敏感性。

## 可执行命令

```bash
Rscript scripts/its.R --data series.csv --time month --y rate --intervention 2024-01
Rscript scripts/its_diagnostics.R --fit its.rds --out diagnostics/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 干预时点不由数据峰值反推
- 残差自相关已检查
- 季节性项有先验依据

## 常见错误

- 不要在只有 1 个干预后点时估计斜率变化
- 不要把同时发生的其他政策归因给单一干预

## 上游与许可

- segmented: https://cran.r-project.org/package=segmented (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
