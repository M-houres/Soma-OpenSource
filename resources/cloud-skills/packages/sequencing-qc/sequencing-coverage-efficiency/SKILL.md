---
name: "测序覆盖度与捕获效率评估"
displayName: "测序覆盖度与捕获效率评估"
description: "当用户需要评估 WGS、WES 或面板测序的覆盖深度、均一性、可调用区域和捕获效率时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0137"
    group: "测序质控"
    phase: "report"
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
    sourceId: "sequencing-coverage-efficiency"
    legacyId: "codar-genomics-skill-34a85dd44d83"
---

# 测序覆盖度与捕获效率评估

> Soma 云市场技能 · SOMA-SK-0137 · 测序质控

确认 BAM/CRAM 的参考、目标 BED、是否计入重复/低质量读段，以及 10×、20×、30× 等阈值的业务含义。

WGS 报告全基因组或高可信区域的深度分布与均一性；WES/面板同时报告 on-target、近靶、离靶、fold-80、目标碱基阈值覆盖和每个关键区域的最低覆盖。平均深度不能说明是否存在大片盲区。

用 mosdepth、samtools depth 或 Picard 时固定 mapQ、baseQ 和重叠读段处理。检查 BED 是否排序、合并、与参考 contig 匹配，并随机核对若干低覆盖区域。

交付逐样本汇总、逐区域/碱基结果、低覆盖 BED、计算口径及补测或正交检测建议。
