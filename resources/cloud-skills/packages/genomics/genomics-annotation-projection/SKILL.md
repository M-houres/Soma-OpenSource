---
name: "跨物种基因注释投影"
displayName: "跨物种基因注释投影"
description: "当用户需要把已注释参考物种的基因模型投影到近缘新组装基因组时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0174"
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
    sourceId: "genomics-annotation-projection"
    legacyId: "codar-genomics-skill-6a22d56655e6"
---

# 跨物种基因注释投影

> Soma 云市场技能 · SOMA-SK-0174 · 基因组学

确认参考和目标确实足够近缘，并评估目标组装连续性。输入包括参考 FASTA/GFF3、目标 FASTA 和必要的蛋白/转录证据。

使用 Liftoff、miniprot 或同源比对时保留覆盖度、身份度、完整 CDS 和一对多状态。不能为追求“映射率”把拆分、融合或仅部分覆盖的模型直接当完整基因。

重点审查未投影基因、异常拷贝扩张、跨 contig 模型、内部终止和 CDS frame。共线性与转录证据可帮助区分真实缺失、组装断裂和投影失败。

交付目标 GFF3、映射统计、部分/重复/未映射清单及需从头注释的区域。远缘物种应转用证据整合的结构注释，而非继续放宽投影阈值。
