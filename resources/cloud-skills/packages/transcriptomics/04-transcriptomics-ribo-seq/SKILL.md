---
name: "Ribo-seq翻译组分析"
displayName: "Ribo-seq翻译组分析"
description: "用于从Ribo-seq读段校准P-site、评估三核苷酸周期性、识别翻译ORF，并与匹配RNA-seq联合估计翻译效率。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0396"
    group: "转录组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-transcriptomics/0.3.2/package.tar.gz"
      commit: "5b55cdee32fec2c3c4595a7e980f8e1158736e91acf8993a7aa24f4661557975"
      kind: soma-import
    references: []
  source:
    package: "04 转录组学"
    sourceId: "04-transcriptomics-ribo-seq"
---

# Ribo-seq翻译组分析

> Soma 云市场技能 · SOMA-SK-0396 · 转录组学

## 开始前

确认接头、核糖体和tRNA污染序列、读长范围、核酸酶方案、参考GTF、是否有起始位点处理以及匹配RNA-seq和生物学重复。

## 执行流程

1. 去接头并过滤rRNA/tRNA等污染，保留各读长的数量；采用剪接感知比对并控制多重比对。
2. 对每个主要读长分别从起止密码子元基因图校准P-site偏移，不能给所有长度套同一偏移。
3. 检查CDS富集、三核苷酸周期性、reading frame、起止位点峰、读长分布和重复一致性；不合格读长单独剔除。
4. 用RiboCode、RiboTaper等结合周期性与起止证据识别已知和新ORF，处理重叠ORF、uORF及非典型起始位点。
5. 翻译效率用Ribo-seq与RNA-seq计数的联合模型检验交互效应，不能只计算两个TPM或比值后做普通检验。

## 交付与解释

交付P-site轨道、读长偏移、周期性质控、ORF清单和翻译效率结果。核糖体占据提示翻译活动，但短暂扫描、停滞和技术偏倚会影响对蛋白产量的解释。
