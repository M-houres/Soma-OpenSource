---
name: "线粒体变异与异质性分析"
displayName: "线粒体变异与异质性分析"
description: "当用户需要检测线粒体 DNA 变异、低频异质性并避免 NUMT 和污染造成误报时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0193"
    group: "基因组学"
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
    sourceId: "01-genome-mtdna-variant-calling"
---

# 线粒体变异与异质性分析

> Soma 云市场技能 · SOMA-SK-0193 · 基因组学

确认组织类型、测序深度、线粒体参考版本和目标检测下限。血液、肌肉和其他组织的异质性比例不能视为可互换。

从全基因组比对中提取候选读段时，应避免 NUMT 误归属；必要时使用包含核与线粒体序列的参考重新比对。低频调用同时要求足够深度、双链支持、位置质量和碱基质量。

重点排查同聚物、读段端部、链偏倚、污染、NUMT 同源区和极端覆盖。环状基因组起点附近需要重排或专门处理，避免人为断点。

输出 mtDNA 变异、异质性比例、逐位点深度、过滤证据和检测限。接近阈值或有医学意义的候选需要独立复核。
