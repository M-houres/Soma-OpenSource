---
name: "测序读段修剪"
displayName: "测序读段修剪"
description: "当用户需要去除已确认的接头或低质量尾部，并尽量避免无理由丢失有效读段时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0136"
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
    sourceId: "01-genome-reads-trimming"
---

# 测序读段修剪

> Soma 云市场技能 · SOMA-SK-0136 · 测序质控

修剪必须由原始质控或文库结构驱动。先确认真实接头、单双端、UMI/条码位置和下游分析对读长的要求。

用 fastp、cutadapt 或 Trim Galore 时设置接头与最短保留长度；UMI、扩增子引物和小 RNA 使用各自流程，不能当普通接头处理。不要仅因为末端质量略降就固定截去若干碱基。

比较处理前后：

- 读段和碱基保留比例；
- 长度分布与配对同步；
- 接头残留和每碱基质量；
- 下游比对或 k-mer 指标是否改善。

输出修剪后 FASTQ、完整参数、丢弃原因和前后 QC。若修剪显著缩短读段但不改善下游，应保留原始数据并重新评估规则。
