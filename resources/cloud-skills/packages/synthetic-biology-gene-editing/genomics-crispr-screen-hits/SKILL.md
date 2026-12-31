---
name: "CRISPR筛选命中分析"
displayName: "CRISPR筛选命中分析"
description: "当用户需要从已通过质控的混合CRISPR筛选计数中选择合适统计模型并获得可复验命中基因时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0695"
    group: "合成生物学与基因编辑"
    phase: "qc"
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
    sourceId: "genomics-crispr-screen-hits"
    legacyId: "codar-synthetic-biology-skill-b8f6e93ae6b8"
---

# CRISPR筛选命中分析

> Soma 云市场技能 · SOMA-SK-0695 · 合成生物学与基因编辑

## 先按实验设计选模型

需要 gRNA 计数、样本和条件、时间点、细胞系、批次、重复、文库映射及阳阴性对照。两条件终点可考虑 MAGeCK RRA；多条件或时间序列用 MLE；药物筛选可比较 drugZ；多细胞系依赖性需考虑 Chronos 等模型。模型名称不能替代设计矩阵。

## 命中判定

1. 继承上游样本质量结论，并记录排除或降权的样本。
2. 用正确对照构建设计，检查批次、配对和交互项能否估计。
3. 需要时处理拷贝数切割毒性和导向RNA效能，但保留未校正结果作比较。
4. 联合基因效应、FDR、同一基因多条导向RNA方向及对照恢复能力排序。
5. 对关键候选用第二种合理模型或留出重复复核，区分稳定、方法依赖和矛盾结果。

## 结果交付

提供设计矩阵、模型选择、基因效应/FDR、导向RNA支持度、多方法一致性和验证优先级。显著但效应微弱、只由单条导向RNA支持或质量门未通过的结果不得列为高置信命中。
