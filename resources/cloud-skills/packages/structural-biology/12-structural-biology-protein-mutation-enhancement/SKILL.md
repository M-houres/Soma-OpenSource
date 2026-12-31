---
name: "蛋白质突变效应评估"
displayName: "蛋白质突变效应评估"
description: "用于评估突变对稳定性、界面、活性位点和构象的可能影响并排序候选；当用户提出定点突变或变体解释时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0621"
    group: "结构生物学"
    phase: "report"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-protein-mutation-enhancement"
---

# 蛋白质突变效应评估

> Soma 云市场技能 · SOMA-SK-0621 · 结构生物学

1. 核对序列版本、残基编号、同工型和参考结构，确认野生型残基一致。
2. 判断位点位于核心、表面、界面、活性位点还是无序区，并检查保守性。
3. 综合多个稳定性或界面方法，报告方向、一致性和适用范围，不机械平均异构分数。
4. 对关键突变建模并检查局部碰撞、氢键、盐桥及构象替代；必要时比较多结构状态。
5. 输出证据表、风险等级、可检验机制和实验优先级。

计算ΔΔG和语言模型分数不是临床致病性结论，也不能直接代表表达量或活性。
