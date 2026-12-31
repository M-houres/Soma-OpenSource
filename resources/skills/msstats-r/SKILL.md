---
name: msstats-r
description: "用 MSstats 做质谱蛋白/肽段差异分析，处理 run 级归一化、缺失值与实验设计。"
license: Apache-2.0
compatibility: "Requires R>=4.3, MSstats, MSstatsTMT. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "MSstats", "MSstatsTMT"]
    inputs: ["MaxQuant/Skyline 输出", "run/样本映射", "实验设计"]
    outputs: ["蛋白差异表", "归一化数据", "QC 图"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id msstats-r"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "MSstats"
        url: "https://github.com/Vitek-Lab/MSstats"
        license: "Artistic-2.0"
---

# MSstats 蛋白组差异分析

## 适用范围

用 MSstats 做质谱蛋白/肽段差异分析，处理 run 级归一化、缺失值与实验设计。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | MaxQuant/Skyline 输出；run/样本映射；实验设计 |
| 输出 | 蛋白差异表；归一化数据；QC 图 |

## 工作流

1. 先对齐 run、样本、组与批次。
2. 检查缺失模式与归一化前后分布。
3. 按设计拟合混合模型，定义对照。
4. 报告 log2FC、p/q 与置信区间。
5. 做缺失值/归一化敏感性。

## 可执行命令

```bash
Rscript scripts/msstats.R --input evidence.txt --annotation annotation.csv --out msstats.rds
Rscript scripts/msstats_results.R --fit msstats.rds --contrast group_treated_vs_control --out results.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- run 映射完整
- 归一化前后 QC 通过
- 缺失值处理规则明确

## 常见错误

- 不要把肽段当独立生物学重复
- 不要忽略批次与上样量

## 上游与许可

- MSstats: https://github.com/Vitek-Lab/MSstats (Artistic-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
