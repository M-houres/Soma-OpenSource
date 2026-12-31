---
name: "流式细胞差异丰度与状态分析"
displayName: "流式细胞差异丰度与状态分析"
description: "用于比较流式/CyTOF细胞亚群丰度和标记状态的组间、纵向或配对差异；当聚类或门控结果已完成时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0116"
    group: "流式与质谱成像"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "immunology-flow-differential-state"
    legacyId: "codar-immunomics-skill-794dc76e7289"
---

# 流式细胞差异丰度与状态分析

> Soma 云市场技能 · SOMA-SK-0116 · 流式与质谱成像

1. 保留样本为统计单位，不能把单细胞事件当作独立生物重复。
2. 丰度分析明确父群体分母，使用适合比例、计数或组成数据的模型。
3. 状态分析在预定义细胞群内比较标记表达，纳入批次、个体和时间结构。
4. 对细胞群和标记统一校正多重检验，并报告效应量与置信区间。
5. 输出样本级统计表、模型公式、敏感性分析和关键群体图。

差异簇必须回到原始标记与门控复核；极低事件数结果不得作强结论。
