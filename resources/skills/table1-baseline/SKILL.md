---
name: table1-baseline
description: "生成符合期刊规范的 Table 1，报告缺失、标准化差异与组间比较，不把 P 值当平衡指标。"
license: Apache-2.0
compatibility: "Requires R>=4.3, gtsummary, flextable. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "gtsummary", "flextable"]
    inputs: ["分析数据集", "分组变量", "变量类型字典"]
    outputs: ["Table 1 DOCX/HTML", "SMD 表", "缺失汇总"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id table1-baseline"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "gtsummary"
        url: "https://github.com/ddsjoberg/gtsummary"
        license: "MIT"
---

# Table 1 基线表与组间比较

## 适用范围

生成符合期刊规范的 Table 1，报告缺失、标准化差异与组间比较，不把 P 值当平衡指标。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 分析数据集；分组变量；变量类型字典 |
| 输出 | Table 1 DOCX/HTML；SMD 表；缺失汇总 |

## 工作流

1. 先锁定变量类型与分组，连续变量按分布选择均值/中位数。
2. 报告每组 n、缺失数与总体。
3. 用标准化差异 SMD 比较基线，不用 P 值筛选协变量。
4. 对分类变量保留小单元格抑制规则。
5. 输出可编辑表格并附变量字典。

## 可执行命令

```bash
Rscript scripts/table1.R --data analysis.csv --group exposure --out table1.docx
Rscript scripts/smd.R --data analysis.csv --group exposure --out smd.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 百分比分母明确
- 缺失单独一列
- SMD 计算与变量类型匹配

## 常见错误

- 不要用 P 小于 0.05 决定纳入协变量
- 不要隐藏小单元格

## 上游与许可

- gtsummary: https://github.com/ddsjoberg/gtsummary (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
