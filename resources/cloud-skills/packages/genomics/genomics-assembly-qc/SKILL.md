---
name: "基因组从头组装与质控"
displayName: "基因组从头组装与质控"
description: "当用户需要为细菌、真菌、动植物或其他物种选择从头组装策略并系统评价成品质量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0155"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "genomics-assembly-qc"
    legacyId: "codar-genomics-skill-60dabe524e2d"
---

# 基因组从头组装与质控

> Soma 云市场技能 · SOMA-SK-0155 · 基因组学

先估计基因组大小、杂合度、重复比例、倍性和有效覆盖，再选择组装路线。细菌、单倍体、杂合二倍体和多倍体不能套用同一组装策略。

短读长适合小而简单的基因组；HiFi 常用 hifiasm 等处理高准确长读，ONT 可用 Flye 等并安排相应抛光。需要染色体级结果时再引入 Hi-C、光学图谱或遗传图谱，保留组装图与未放置序列。

质量不能只看 N50。联合报告 BUSCO、k-mer 完整度/QV、错组装、污染、重复单倍型和读段回贴。高 N50 但 BUSCO 重复异常可能是未去除 haplotig。

交付 FASTA/GFA、组装策略、质控矩阵、污染与冗余处理、仍未解决的结构问题。
