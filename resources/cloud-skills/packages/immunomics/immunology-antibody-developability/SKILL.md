---
name: "抗体工程与可开发性评估"
displayName: "抗体工程与可开发性评估"
description: "当用户需要开展抗体人源化、亲和力成熟、序列风险检查和聚集、稳定性等可开发性综合评估时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0745"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "immunology-antibody-developability"
    legacyId: "codar-immunomics-skill-9d26269418e5"
---

# 抗体工程与可开发性评估

> Soma 云市场技能 · SOMA-SK-0745 · 免疫组学

先明确抗体格式、物种来源、靶点、表位、功能测定和需要保留的关键残基。人源化不能只最大化人源框架相似度；CDR 构象、Vernier 位点、VH/VL 配对和已知功能残基需要共同保护。

生成候选后检查序列身份、潜在免疫原性、非预期糖基化、脱酰胺、异构化、氧化、游离半胱氨酸、疏水斑块、电荷和自互作风险。亲和力优化必须同时保持特异性、表达、稳定性和功能，不能只依据单一打分挑选。

需要组织候选设计和实验漏斗时读取[设计与可开发性规范](references/设计与可开发性规范.md)。交付候选序列、每处突变理由、结构位置、风险标记、预期收益和分阶段验证方案。

计算结果只用于缩小实验空间。亲和力、表达、聚集、热稳定性、非特异结合和细胞功能必须通过实验确认，不能将预测直接描述为已改良抗体。
