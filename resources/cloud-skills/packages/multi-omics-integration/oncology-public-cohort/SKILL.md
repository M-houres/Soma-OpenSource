---
name: "癌症公共队列分析"
displayName: "癌症公共队列分析"
description: "用于检索和分析TCGA或cBioPortal中的癌症分子与临床队列；当用户需要外部频率、共变或生存验证时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0817"
    group: "多组学整合"
    phase: "acquire"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "oncology-public-cohort"
    legacyId: "codar-cancer-genomics-skill-810674cdf14b"
---

# 癌症公共队列分析

> Soma 云市场技能 · SOMA-SK-0817 · 多组学整合

1. 明确癌种、队列、分子平台、样本类型和主要临床终点，避免混合原发与转移样本。
2. 记录研究标识、数据版本、下载日期和患者—样本映射，处理同一患者多样本。
3. 按可检测分母计算变异频率，表达和CNV分析处理平台、纯度及批次。
4. 生存或临床关联预先定义协变量与时间起点，校正多重比较并检查比例风险。
5. 输出队列纳排、数据字典、分析脚本和可复查结果。

公共队列是观察性数据；关联不代表预后独立性或治疗预测价值。
