---
name: "ACMG与ClinGen胚系CNV分类"
displayName: "ACMG与ClinGen胚系CNV分类"
description: "用于按ACMG/ClinGen技术标准解释胚系缺失和重复；当用户提供CNV坐标、基因内容与表型并需要临床分级时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0936"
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
    sourceId: "clinical-cnv-classification"
    legacyId: "codar-clinical-genomics-skill-696719e6ca9d"
---

# ACMG与ClinGen胚系CNV分类

> Soma 云市场技能 · SOMA-SK-0936 · 临床基因组学

1. 规范化基因组版本、区间、类型和拷贝数，核对平台分辨率与断点不确定性。
2. 评估剂量敏感基因、已知区域、基因内容、群体频率和与患者表型的重叠。
3. 收集病例、分离、遗传来源与功能证据，严格区分缺失和重复机制。
4. 依据评分框架逐项计分并记录证据，边界情况提供敏感性分析。
5. 输出评分表、五级分类、关键基因、验证与家系检测建议。

CNV大小本身不是致病性的充分依据；嵌合、复杂重排和断点基因需额外分析。
