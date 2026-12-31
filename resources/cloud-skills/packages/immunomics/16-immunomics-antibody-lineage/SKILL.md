---
name: "BCR抗体谱系重建"
displayName: "BCR抗体谱系重建"
description: "用于BCR克隆家族划分、体细胞高突变、胚系推断和抗体谱系树重建；当用户研究亲和成熟或抗体进化时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0761"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "16-immunomics-antibody-lineage"
---

# BCR抗体谱系重建

> Soma 云市场技能 · SOMA-SK-0761 · 免疫组学

1. 使用与个体匹配或经审查的胚系库进行V(D)J注释，处理等位基因缺失。
2. 依据V/J、CDR3长度和相似度划分克隆家族，系统评估阈值敏感性。
3. 重建未突变共同祖先，区分替换与沉默突变并检查测序/扩增错误。
4. 构建谱系树并标注时间点、同种型、组织和突变，比较多个近似树。
5. 输出家族成员、祖先序列、谱系树、突变路径和不确定节点。

树的内节点是推断序列；没有功能实验时不能把某条分支直接解释为亲和力提升。
