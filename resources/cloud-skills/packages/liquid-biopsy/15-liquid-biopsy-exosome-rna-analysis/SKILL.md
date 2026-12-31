---
name: "细胞外囊泡RNA分析"
displayName: "细胞外囊泡RNA分析"
description: "用于细胞外囊泡RNA测序的质控、定量、差异和标志物分析；当样本来自血浆、尿液等低输入体液时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0953"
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
    sourceId: "15-liquid-biopsy-exosome-rna-analysis"
---

# 细胞外囊泡RNA分析

> Soma 云市场技能 · SOMA-SK-0953 · 液体活检

1. 核对EV分离方法、体液类型、溶血指标、RNA提取、建库类型和外源对照。
2. 评估读长、接头二聚体、rRNA、miRNA或其他RNA组成及低复杂度。
3. 使用与短RNA或总RNA相符的比对和定量方法，处理多重比对与异构体。
4. 差异分析控制批次、输入量、溶血和细胞污染，候选标志物用嵌套验证。
5. 输出RNA丰度、EV/污染质控、差异结果和候选验证方案。

细胞外囊泡RNA结论取决于分离纯度；不能把共分离脂蛋白或细胞碎片信号默认为EV来源，也不能在缺少亚型证据时将全部EV称为外泌体。
