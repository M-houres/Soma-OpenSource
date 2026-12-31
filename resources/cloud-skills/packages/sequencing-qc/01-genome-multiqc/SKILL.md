---
name: "多样本质控汇总"
displayName: "多样本质控汇总"
description: "当用户需要把 FastQC、比对、覆盖度和变异检测等多样本质控结果汇总并发现批次异常时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0138"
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
    sourceId: "01-genome-multiqc"
---

# 多样本质控汇总

> Soma 云市场技能 · SOMA-SK-0138 · 测序质控

收集实际生成的 FastQC、比对、重复、覆盖和变异统计，再用 MultiQC 或结构化表汇总。缺少报告的样本要显式标红，不能在汇总中悄悄消失。

按 lane、测序批次、捕获 kit、中心和样本类型分组查看。单个样本过阈值与整批指标整体漂移的处理不同；阈值来自本项目的测序设计和验证要求。

把指标分成三类：

- 输入质量：读数、Q30、接头和长度。
- 比对/覆盖：比对率、重复、插入片段、深度与均一性。
- 结果质量：变异数、Ti/Tv、杂合度、污染与身份。

交付项目概览、异常样本、原始报告位置和处理建议。汇总报告用于发现问题，不能代替逐样本原始图复核。
