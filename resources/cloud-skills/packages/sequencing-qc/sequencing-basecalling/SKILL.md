---
name: "Nanopore碱基识别"
displayName: "Nanopore碱基识别"
description: "当用户需要把 Nanopore POD5/FAST5 转为碱基序列，并选择模型、条码拆分和修饰检测设置时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0144"
    group: "测序质控"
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
    sourceId: "sequencing-basecalling"
    legacyId: "codar-genomics-skill-051d110c21d5"
---

# Nanopore碱基识别

> Soma 云市场技能 · SOMA-SK-0144 · 测序质控

必须知道 flow cell、测序 kit、chemistry、原始格式和 Dorado 版本；模型与 chemistry 不匹配时不要继续。

## 模型取舍

- fast：快速查看产量或排查运行，不适合作为高精度最终结果。
- hac：速度和准确度折中。
- sup：计算开销大，适合变异、组装等对准确度敏感的任务。
- 修饰碱基：使用与基础模型配套的 modified-base 模型，并保留相应 BAM 标签。

先在一小批 POD5 上验证模型、设备和输出，再做全量 basecalling。条码拆分使用实际 kit，统计未分类比例和跨条码污染；不要用文件名替代条码判定。

交付 FASTQ 或保留 move/修饰信息的 BAM，同时报告模型文件、版本、总碱基、读段数、Q 分布、N50、未分类条码和失败文件。
