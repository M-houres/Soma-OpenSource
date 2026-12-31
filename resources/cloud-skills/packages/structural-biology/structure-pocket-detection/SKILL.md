---
name: "蛋白质结合口袋识别"
displayName: "蛋白质结合口袋识别"
description: "用于识别和比较蛋白小分子结合口袋、评估可成药性并准备对接区域；当靶点缺少已知配体位点时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0614"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-pocket-detection"
    legacyId: "codar-structural-biology-skill-8a509f648fcf"
---

# 蛋白质结合口袋识别

> Soma 云市场技能 · SOMA-SK-0614 · 结构生物学

1. 准备结构并保留相关辅因子、金属和关键水，区分实验与预测模型。
2. 综合几何、保守性、已知配体和多工具预测得到候选口袋，不能只采用单一最高分。
3. 评估体积、深度、疏水性、极性、可接近性和构象稳定性。
4. 通过同源结构、分子动力学或突变证据验证口袋是否持续存在且具有功能相关性。
5. 输出口袋坐标、残基、评分分解、对接盒建议和不确定性。

“可成药性”是相对优先级而非成药保证；隐蔽口袋与诱导契合需动态证据支持。
