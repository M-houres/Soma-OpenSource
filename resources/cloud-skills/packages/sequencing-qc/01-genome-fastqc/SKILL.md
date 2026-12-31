---
name: "FASTQ质量评估"
displayName: "FASTQ质量评估"
description: "当用户需要检查 FASTQ 原始读段质量、接头、碱基组成和过度代表序列，并决定后续处理时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0143"
    group: "测序质控"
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
    sourceId: "01-genome-fastqc"
---

# FASTQ质量评估

> Soma 云市场技能 · SOMA-SK-0143 · 测序质控

先确认文件是否压缩完整、单双端是否成对、测序平台和预期读长。质控对象是原始读段；不要先修剪再把结果称为“原始质量”。

使用 FastQC 或等价统计查看每碱基质量、N 比例、序列长度、接头、GC、重复和过度代表序列。判读时结合平台：短读长末端下降常见，扩增子或小 RNA 的重复/碱基组成也不服从普通 WGS 预期。

需要给出决定，而不只是转交 HTML：

- 接头信号明确且会影响比对或定量：建议针对实际接头修剪。
- 仅末端轻微降质：先评估下游工具容忍度，避免无理由截短。
- 个别样本整体偏离同批次：检查上样、lane、污染和样本身份。

输出逐样本异常、影响范围、是否需要修剪或重测，以及用于判断的关键图。
