---
name: "cfDNA甲基化早筛与组织溯源"
displayName: "cfDNA甲基化早筛与组织溯源"
description: "用于cfDNA甲基化信号的癌症早筛、组织来源分类和模型验证；当用户提供亚硫酸氢盐或富集型甲基化数据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0959"
    group: "液体活检"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-liquid-biopsy/0.3.0/package.tar.gz"
      commit: "7f09f4ba6ccf21c01f614bc3609aa2b758a2bb714fda2e5ad4c1298108981395"
      kind: soma-import
    references: []
  source:
    package: "15 液体活检"
    sourceId: "15-liquid-biopsy-cancer-origin-prediction"
---

# cfDNA甲基化早筛与组织溯源

> Soma 云市场技能 · SOMA-SK-0959 · 液体活检

1. 明确实验技术、输入量、转化效率或富集偏倚、癌种构成和对照人群。
2. 完成位点或区域质控，处理批次、年龄、吸烟和血细胞组成等混杂因素。
3. 以受试者为单位划分训练、调参与测试集，防止同一人的重复样本泄漏。
4. 同时评估灵敏度、特异度、阳性预测值、分期表现、校准和组织来源混淆矩阵。
5. 输出锁定特征、模型、阈值、独立测试结果和适用人群边界。

病例对照性能通常高估真实筛查效果；临床应用需前瞻性目标人群验证。
