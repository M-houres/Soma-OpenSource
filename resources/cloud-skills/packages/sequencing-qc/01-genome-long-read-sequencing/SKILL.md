---
name: "长读长测序质控"
displayName: "长读长测序质控"
description: "当用户需要评估 Nanopore 或 PacBio 长读长的长度、质量、产量、污染和平台特征时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0140"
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
    sourceId: "01-genome-long-read-sequencing"
---

# 长读长测序质控

> Soma 云市场技能 · SOMA-SK-0140 · 测序质控

输入可以是原始信号、basecalled FASTQ 或 BAM；报告要说明处于哪一阶段。确认平台、chemistry、run/flow cell 和预期基因组大小。

至少查看总碱基、读段数、长度 N50/N90、质量分布、按时间/通道的产量和预计覆盖。ONT 关注孔道衰减、短碎片峰和条码串扰；HiFi 关注 CCS passes、读长与准确度。

分类或比对少量读段评估污染和样本身份。只报 N50 会掩盖低质量长读、整体产量不足或后半程运行崩溃。

输出逐 run/样本质控、是否需要过滤/补测、可支持的组装或变异任务，以及任何 basecalling 模型差异。
