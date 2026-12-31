---
name: "ctDNA动态与MRD监测"
displayName: "ctDNA动态与MRD监测"
description: "用于纵向ctDNA变化、分子残留病和复发预警分析；当用户有治疗前后多个时间点或肿瘤知情面板时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0964"
    group: "液体活检"
    phase: "validate"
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
    sourceId: "15-liquid-biopsy-mrd-detection"
---

# ctDNA动态与MRD监测

> Soma 云市场技能 · SOMA-SK-0964 · 液体活检

1. 明确采血时间相对手术或治疗的关系、肿瘤知情还是固定面板、阳性判定规则。
2. 每个时间点检查血浆量、独立分子深度、白细胞对照和样本可比性。
3. 采用多位点联合模型时锁定患者特异位点，防止用后续结果回选标记造成偏倚。
4. 报告绝对分子数、VAF、阳性概率和相对基线变化，并处理不可检出值。
5. 输出时间序列、MRD判定、检测限、领先时间和技术/生物学解释。

单次阴性不等于无残留；临床干预阈值必须来自经验证试验而非本分析自行设定。
