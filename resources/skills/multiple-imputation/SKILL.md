---
name: multiple-imputation
description: "按缺失机制选择插补模型，生成多重插补数据集并汇总效应，报告缺失比例与敏感性。"
license: Apache-2.0
compatibility: "Requires R>=4.3, mice, mitools. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: qc
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "mice", "mitools"]
    inputs: ["分析数据集", "缺失模式", "插补模型变量"]
    outputs: ["m 个插补数据集", "Rubin 合并估计", "缺失机制敏感性"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id multiple-imputation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "mice"
        url: "https://github.com/amices/mice"
        license: "GPL-2.0"
---

# 多重插补与缺失数据敏感性

## 适用范围

按缺失机制选择插补模型，生成多重插补数据集并汇总效应，报告缺失比例与敏感性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 分析数据集；缺失模式；插补模型变量 |
| 输出 | m 个插补数据集；Rubin 合并估计；缺失机制敏感性 |

## 工作流

1. 先做缺失模式表与缺失比例，不直接插补。
2. 把结局、暴露与辅助变量纳入插补模型，避免只插补协变量。
3. 设置 m 与迭代次数，检查链收敛。
4. 用 Rubin 规则合并，报告组内/组间方差。
5. 做完整病例、worst-case 与 delta-adjustment 敏感性。

## 可执行命令

```bash
Rscript scripts/mice_impute.R --data analysis.csv --m 20 --out imputed/
Rscript scripts/pool_models.R --imputed imputed/ --formula y ~ x + age + sex
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 插补前后分布无明显漂移
- m 大于等于 20 或按 FMI 调整
- 收敛图无趋势

## 常见错误

- 不要用均值插补作为主分析
- 不要在插补模型中放入结局之后的变量

## 上游与许可

- mice: https://github.com/amices/mice (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
