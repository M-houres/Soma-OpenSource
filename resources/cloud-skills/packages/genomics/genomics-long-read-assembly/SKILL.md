---
name: "长读长从头组装"
displayName: "长读长从头组装"
description: "当用户需要使用 Nanopore、PacBio HiFi 或混合数据进行从头基因组组装与抛光时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0160"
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
    sourceId: "genomics-long-read-assembly"
    legacyId: "codar-genomics-skill-621e40d260ec"
---

# 长读长从头组装

> Soma 云市场技能 · SOMA-SK-0160 · 基因组学

根据平台、覆盖、倍性、杂合度和目标成品选择组装器。HiFi 的高准确读段和 ONT 的长度/误差特征需要不同参数，不能互换预设。

保留组装图，先判断是否需要单倍型分离、亲本信息或 Hi-C。ONT 组装安排与数据匹配的长读及必要短读抛光；HiFi 避免无依据的多轮抛光破坏真实变异。去冗余前区分 haplotig 与真实重复/拷贝。

评价 k-mer QV、完整度、错组装、重复单倍型、污染和读段回贴，而不只看 contig N50。染色体 scaffold 还要检查方向、连接和接触图。

交付 FASTA/GFA、单倍型状态、抛光记录、质量矩阵和未解决区域。
