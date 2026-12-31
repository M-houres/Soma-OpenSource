---
name: "三联体与家系变异排序"
displayName: "三联体与家系变异排序"
description: "用于三联体或扩展家系中的新发、隐性、显性、X连锁和复合杂合变异排序；当用户提供家系VCF和表型时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0933"
    group: "临床基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-clinical-genomics/0.3.2/package.tar.gz"
      commit: "9e4056de6beb32a2128edd3b41204b44b282993ae337fbde64276b5136c5fc90"
      kind: soma-import
    references: []
  source:
    package: "13 临床基因组学"
    sourceId: "13-clinical-genomics-trio-analysis"
---

# 三联体与家系变异排序

> Soma 云市场技能 · SOMA-SK-0933 · 临床基因组学

1. 先核对亲缘、样本身份、性别、覆盖与基因型质量，确认家系结构可靠。
2. 按可能遗传模式筛选新发、纯合、复合杂合、X连锁、线粒体和嵌合候选。
3. 新发候选检查父母位点深度与等位平衡；复合杂合需要相位或家系证据确认反式。
4. 结合群体频率、基因机制、变异后果和HPO匹配排序，并保留非典型模型。
5. 输出候选表、遗传模式、读段证据、相位状态和验证计划。

家系阴性不能排除低水平嵌合、结构变异、重复扩增或难测区域；候选必须人工复核。
