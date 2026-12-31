---
name: "cfDNA预处理与UMI共识"
displayName: "cfDNA预处理与UMI共识"
description: "用于cfDNA靶向测序的读段质控、UMI家族构建、单双链共识和背景错误控制；当用户从原始液体活检数据开始时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0960"
    group: "液体活检"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-liquid-biopsy/0.3.0/package.tar.gz"
      commit: "7f09f4ba6ccf21c01f614bc3609aa2b758a2bb714fda2e5ad4c1298108981395"
      kind: soma-import
    references: []
  source:
    package: "15 液体活检"
    sourceId: "oncology-cfdna-umi-consensus"
    legacyId: "codar-liquid-biopsy-skill-9e3ea67c5824"
---

# cfDNA预处理与UMI共识

> Soma 云市场技能 · SOMA-SK-0960 · 液体活检

1. 核对样本类型、采血管、处理时间、建库方案、UMI结构、面板和阴性对照。
2. 检查接头、读长、插入片段和污染，再按建库结构提取UMI并校正测序错误。
3. 以位置、方向和UMI聚类形成家族，明确最小家族大小、单链或双链共识规则。
4. 统计原始深度、独立分子深度、家族大小、共识产率和各替换类型背景噪声。
5. 输出共识BAM、分子级QC、失败样本和检测限相关参数。

高原始深度不等于高独立分子深度；过度合并UMI会吞掉真实低频变异。
