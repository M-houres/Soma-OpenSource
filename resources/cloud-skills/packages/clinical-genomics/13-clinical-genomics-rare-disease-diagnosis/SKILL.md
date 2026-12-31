---
name: "罕见病基因组诊断"
displayName: "罕见病基因组诊断"
description: "用于整合表型、家系、小变异、CNV/SV和证据评级形成罕见病诊断候选；当用户需要端到端病例解释时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0928"
    group: "临床基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-clinical-genomics/0.3.2/package.tar.gz"
      commit: "9e4056de6beb32a2128edd3b41204b44b282993ae337fbde64276b5136c5fc90"
      kind: soma-import
    references: []
  source:
    package: "13 临床基因组学"
    sourceId: "13-clinical-genomics-rare-disease-diagnosis"
---

# 罕见病基因组诊断

> Soma 云市场技能 · SOMA-SK-0928 · 临床基因组学

1. 建立病例摘要、HPO、家系、既往检查、主要鉴别诊断和知情同意边界。
2. 审核测序覆盖、样本一致性和不同变异类型的可检测范围，明确技术盲区。
3. 按遗传模式整合SNV/Indel、CNV/SV、线粒体、重复扩增和嵌合候选。
4. 对高优先级候选完成基因—疾病有效性、ACMG/ClinGen证据和表型一致性评估。
5. 输出分级候选、验证与家系检测建议、阴性病例再分析计划和偶然发现边界。

本Skill支持分析和证据整理，不提供未经临床审核的诊断、治疗或生育决定。
