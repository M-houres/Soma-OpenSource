---
name: "短读长WGS分析"
displayName: "短读长WGS分析"
description: "当用户需要设计或执行从短读长全基因组 FASTQ 到分析就绪比对和胚系小变异结果的流程时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0188"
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
    sourceId: "01-genome-wgs"
---

# 短读长WGS分析

> Soma 云市场技能 · SOMA-SK-0188 · 基因组学

这是从 FASTQ 到胚系小变异的串联任务。开始前锁定参考 FASTA、known-sites、样本关系、预期覆盖和目标交付。

复杂队列需要选择调用器或排查联合分型时，读取 [方法细节](references/方法细节.md)。

## 主流程

原始质量检查 → BWA-MEM2 比对与 read group → 重复标记 → 必要的 BQSR → GATK/DeepVariant 单样本调用 → 队列联合分型 → 过滤与功能注释。

每一阶段使用同一参考和 contig 集。队列联合分型前逐一核对样本与 gVCF；性染色体和非二倍体区域使用合适倍性。

交付分析就绪 BAM/CRAM、gVCF/VCF、样本身份与污染检查、覆盖、Ti/Tv、杂合度和批次诊断。未覆盖或低可调用区域应单列，不能把“无记录”解释为纯合参考。
