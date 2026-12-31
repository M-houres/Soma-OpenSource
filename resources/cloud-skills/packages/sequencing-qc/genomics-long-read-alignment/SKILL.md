---
name: "长读长序列比对"
displayName: "长读长序列比对"
description: "当用户需要把 Nanopore 或 PacBio 长读长比对到参考基因组并支持变异、异构体或甲基化分析时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0142"
    group: "测序质控"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "genomics-long-read-alignment"
    legacyId: "codar-genomics-skill-9fa27c62ad98"
---

# 长读长序列比对

> Soma 云市场技能 · SOMA-SK-0142 · 测序质控

确认平台、数据是 DNA 还是 RNA、是否 HiFi，以及下游需要保留哪些标签。参考构建和 alt/decoy 选择需与后续调用器一致。

minimap2 使用与数据匹配的 preset：ONT、HiFi 和剪接 RNA 的设置不同。保留 supplementary alignment 供结构变异分析；RNA 比对保留剪接方向和 junction 信息；修饰分析不能丢失相关 BAM 标签。

检查 primary/supplementary 比例、覆盖、错配与 Indel、超长嵌合读段、同源区域和参考错配。排序索引后抽查复杂位点。

交付 BAM、索引、比对参数和平台分层指标。为追求“唯一比对”而删除补充比对会破坏结构变异证据。
