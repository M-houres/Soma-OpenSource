---
name: "疫苗表位与人群HLA覆盖设计"
displayName: "疫苗表位与人群HLA覆盖设计"
description: "当用户需要联合T细胞或B细胞表位、抗原保守性和目标人群HLA频率设计候选疫苗并评估覆盖时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0748"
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
    sourceId: "immunology-vaccine-epitope-coverage"
    legacyId: "codar-immunomics-skill-ef98e44cf176"
---

# 疫苗表位与人群HLA覆盖设计

> Soma 云市场技能 · SOMA-SK-0748 · 免疫组学

先定义病原体或肿瘤抗原、目标地区和人群、疫苗平台、HLA 类别、目标免疫反应及安全限制。单个肽的高结合预测不等于能够加工、呈递并产生保护性免疫。

候选生成应联合抗原表达、保守性、变异逃逸、蛋白酶加工、MHC 结合、免疫原性和自身相似性。人群覆盖必须使用目标人群的 HLA 等位基因频率，并说明是否掌握单倍型或连锁信息；不能把不同数据库、不同分辨率的频率直接相加。

需要计算覆盖逻辑、冗余和风险时读取[表位与覆盖规范](references/表位与覆盖规范.md)。交付候选表位、支持证据、覆盖人群、HLA 等位基因、保守性、自身相似性、组合冗余和实验验证方案。

预测适合候选排序，不证明保护效果。传染病与肿瘤疫苗还必须分别考虑病原体变异、免疫逃逸、肿瘤异质性和正常组织安全性。
