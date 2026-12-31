---
name: "液体活检检测性能验证"
displayName: "液体活检检测性能验证"
description: "用于评估液体活检试验的检测限、精密度、准确性、特异度和真实世界适用性；当用户设计分析验证或审查模型性能时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0954"
    group: "液体活检"
    phase: "validate"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-liquid-biopsy/0.3.0/package.tar.gz"
      commit: "7f09f4ba6ccf21c01f614bc3609aa2b758a2bb714fda2e5ad4c1298108981395"
      kind: soma-import
    references: []
  source:
    package: "15 液体活检"
    sourceId: "oncology-liquid-biopsy-validation"
    legacyId: "codar-liquid-biopsy-skill-25a86261e762"
---

# 液体活检检测性能验证

> Soma 云市场技能 · SOMA-SK-0954 · 液体活检

1. 明确预期用途、样本类型、目标变异或信号、报告范围和阳性阈值。
2. 设计跨VAF/浓度、DNA输入、变异类型和重复批次的稀释与重复实验。
3. 分别估计空白限、检出限、定量限、重复性、再现性和干扰因素。
4. 对分类模型报告受试者级灵敏度、特异度、校准、置信区间和预设亚组。
5. 输出验证设计、原始判定、失败模式、锁定阈值和变更控制要求。

不能用训练集或富集病例对照替代独立验证；分析有效性与临床有效性必须分开陈述。
