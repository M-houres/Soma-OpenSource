---
name: robins-i-assessment
description: "按 ROBINS-I 七个领域评估观察性研究的混杂、选择、分类与报告偏倚，给出总体风险。"
license: Apache-2.0
compatibility: "Requires R>=4.3, robvis. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "robvis"]
    inputs: ["观察性研究", "暴露/结局定义", "混杂控制信息"]
    outputs: ["领域判断表", "总体风险", "偏倚方向"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id robins-i-assessment"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "ROBINS-I"
        url: "https://www.riskofbias.info/"
        license: "CC-BY-4.0"
      - name: "robvis"
        url: "https://github.com/mcguinlu/robvis"
        license: "GPL-3.0"
---

# ROBINS-I 非随机研究偏倚评估

## 适用范围

按 ROBINS-I 七个领域评估观察性研究的混杂、选择、分类与报告偏倚，给出总体风险。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 观察性研究；暴露/结局定义；混杂控制信息 |
| 输出 | 领域判断表；总体风险；偏倚方向 |

## 工作流

1. 明确目标试验与比较。
2. 逐领域评估混杂、选择、暴露/结局分类。
3. 判断偏倚方向与预期影响。
4. 给出总体风险与置信度。
5. 用 robvis 可视化。

## 可执行命令

```bash
Rscript scripts/robins_i.R --study study.json --out robins.csv
Rscript scripts/robvis_plot.R --input robins.csv --out robins.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 目标试验明确
- 每个领域有依据
- 偏倚方向有说明

## 常见错误

- 不要用 NOS 替代 ROBINS-I
- 不要忽略时间相关偏倚

## 上游与许可

- ROBINS-I: https://www.riskofbias.info/ (CC-BY-4.0)
- robvis: https://github.com/mcguinlu/robvis (GPL-3.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
