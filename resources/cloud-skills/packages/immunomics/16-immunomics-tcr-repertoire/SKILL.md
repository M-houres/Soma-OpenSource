---
name: "TCR与BCR免疫受体库分析"
displayName: "TCR与BCR免疫受体库分析"
description: "用于TCR或BCR测序数据的V(D)J比对、克隆型构建和受体库质控；当用户提供AIRR-seq、单细胞VDJ或受体序列时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0767"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "16-immunomics-tcr-repertoire"
---

# TCR与BCR免疫受体库分析

> Soma 云市场技能 · SOMA-SK-0767 · 免疫组学

1. 核对受体类型、链、物种、建库方式、UMI、单双端和样本配对信息。
2. 完成读段质控、V(D)J比对、CDR3提取与生产性判断，记录参考胚系库版本。
3. 明确定义克隆型所用链、V/J、CDR3核酸或氨基酸以及相似度阈值。
4. 统计有效重排率、克隆型数、链配对、读数/UMI支持和异常扩增。
5. 输出AIRR兼容表、克隆型丰度、序列质控与不可解释重排。

克隆型定义改变会显著影响结果；不同建库协议的丰度不能未经校正直接比较。
