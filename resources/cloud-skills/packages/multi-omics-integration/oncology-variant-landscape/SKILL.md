---
name: "肿瘤变异图谱可视化"
displayName: "肿瘤变异图谱可视化"
description: "用于制作oncoplot、突变景观、共现互斥和样本临床注释图；当用户需要队列级肿瘤变异展示时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0819"
    group: "多组学整合"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "oncology-variant-landscape"
    legacyId: "codar-cancer-genomics-skill-f5f1feb94f8a"
---

# 肿瘤变异图谱可视化

> Soma 云市场技能 · SOMA-SK-0819 · 多组学整合

1. 统一样本、基因、变异分类和临床注释，记录多变异合并优先级。
2. 明确样本排序依据，分开展示突变、CNV、融合和缺失数据。
3. 频率分母使用可调用且经过质控的样本，不把未测当作野生型。
4. 共现/互斥分析校正突变负荷、肿瘤类型和多重检验。
5. 输出绘图输入表、排序规则、矢量图和完整图注。

图中的高频不等于驱动性；队列构成和检测面板差异必须随图说明。
