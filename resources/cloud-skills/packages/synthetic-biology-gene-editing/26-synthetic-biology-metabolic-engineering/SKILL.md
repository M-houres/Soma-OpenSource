---
name: "代谢网络建模与菌株优化"
displayName: "代谢网络建模与菌株优化"
description: "当用户需要用基因组尺度代谢模型评估培养基、反应通量、基因扰动或产物优化策略时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0687"
    group: "合成生物学与基因编辑"
    phase: "analyze"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-synthetic-biology/0.3.0/package.tar.gz"
      commit: "3d552376b34f2999c685788f11e8fea68b7cd02e70ca6ca90d3ed7ceca3a963b"
      kind: soma-import
    references: []
  source:
    package: "26 合成生物学"
    sourceId: "26-synthetic-biology-metabolic-engineering"
---

# 代谢网络建模与菌株优化

> Soma 云市场技能 · SOMA-SK-0687 · 合成生物学与基因编辑

## 先审计模型

需要 SBML/模型版本、物种和菌株、培养基、交换边界、目标函数、实验生长/产率以及候选基因扰动。检查质量守恒、无界反应、死反应、基因—反应规则和默认交换；基础模型无法生长时先排错。

## 建模路线

1. 把实验培养基转换为明确的摄取/分泌边界，记录单位和需氧条件。
2. 运行 FBA 建立基线，并与实测生长或已知表型比较。
3. 用 FVA 或通量采样检查多解性，避免把单个最优通量当唯一生理状态。
4. 进行单/双基因敲除或反应扰动，区分模型不可行、无效和目标产量改变。
5. 优化产物时同时约束最低生长、底物摄取和副产物，比较不同目标函数与边界。
6. 对候选改造做培养基、边界和模型版本敏感性，再排序实验优先级。

## 交付

提供模型校验、培养基与目标函数、基线/FVA、扰动结果、稳健候选和假设。约束模型给出的是假设下可行状态，不是真实代谢速率或必然的菌株表型。
