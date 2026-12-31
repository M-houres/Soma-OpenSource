---
name: "胚系小变异检测"
displayName: "胚系小变异检测"
description: "当用户需要从生殖系 DNA 的分析就绪 BAM/CRAM 检测 SNV 和短 Indel，并进行单样本或队列联合分型时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0191"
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
    sourceId: "01-genome-snp-calling"
---

# 胚系小变异检测

> Soma 云市场技能 · SOMA-SK-0191 · 基因组学

输入必须是与参考一致、样本身份已核对的分析就绪 BAM/CRAM。确认样本倍性、目标区域和单样本还是队列任务。

可使用 GATK HaplotypeCaller、DeepVariant 或 bcftools。队列优先生成每样本 gVCF 后联合分型；不能把不同参考或调用配置的 gVCF 无说明混合。性染色体、线粒体和非二倍体物种另设倍性。

检查位点与基因型质量、深度、等位平衡、链/位置偏倚、Ti/Tv、杂合度及家系孟德尔错误。过滤保留标签，关键 Indel 回看局部比对。

输出规范化 VCF/gVCF、调用与过滤参数、样本和位点 QC、可调用区域。研究结果不自动构成致病性解释。
