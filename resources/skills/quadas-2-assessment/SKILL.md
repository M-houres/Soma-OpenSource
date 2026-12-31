---
name: quadas-2-assessment
description: "按 QUADAS-2 四领域评估诊断准确性研究的偏倚与适用性，覆盖病例选择、待测试验、参考标准与流程。"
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
    inputs: ["诊断准确性研究", "索引试验与参考标准", "病例谱"]
    outputs: ["领域判断表", "偏倚/适用性图", "总体风险"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id quadas-2-assessment"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "QUADAS-2"
        url: "https://www.bristol.ac.uk/population-health-sciences/projects/quadas/quadas-2/"
        license: "CC-BY-4.0"
---

# QUADAS-2 诊断准确性偏倚评估

## 适用范围

按 QUADAS-2 四领域评估诊断准确性研究的偏倚与适用性，覆盖病例选择、待测试验、参考标准与流程。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 诊断准确性研究；索引试验与参考标准；病例谱 |
| 输出 | 领域判断表；偏倚/适用性图；总体风险 |

## 工作流

1. 明确索引试验、参考标准与目标人群。
2. 逐领域评估偏倚风险与适用性。
3. 检查病例选择是否造成谱偏倚。
4. 判断参考标准与盲法是否独立。
5. 用图表呈现并双人复核。

## 可执行命令

```bash
Rscript scripts/quadas2.R --study study.json --out quadas.csv
Rscript scripts/quadas_plot.R --input quadas.csv --out quadas.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 四领域都评估
- 偏倚与适用性分开
- 双人复核完成

## 常见错误

- 不要把 QUADAS-2 当质量评分
- 不要忽略参考标准不完美

## 上游与许可

- QUADAS-2: https://www.bristol.ac.uk/population-health-sciences/projects/quadas/quadas-2/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
