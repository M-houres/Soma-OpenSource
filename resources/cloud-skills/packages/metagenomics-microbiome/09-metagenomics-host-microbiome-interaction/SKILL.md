---
name: "宿主与微生物互作分析"
displayName: "宿主与微生物互作分析"
description: "当用户需要把微生物组成或功能与宿主基因、免疫、代谢或临床表型联合分析，并建立可验证互作证据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0731"
    group: "宏基因组与微生物组"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "09-metagenomics-host-microbiome-interaction"
---

# 宿主与微生物互作分析

> Soma 云市场技能 · SOMA-SK-0731 · 宏基因组与微生物组

先明确宿主表型、微生物数据、采样部位、时间关系、干预、药物、饮食和批次。宿主与微生物关联极易受到共同环境和反向因果影响，不能把跨组学相关网络直接解释成互作机制。

微生物侧完成污染控制、组成型数据处理和物种或功能注释；宿主侧根据任务处理表达、遗传、免疫、代谢或临床指标。整合模型至少控制供者、采样时间、批次、年龄、性别、治疗和其他预先指定混杂因素；纵向数据使用个体内变化，不把重复采样当作独立个体。

需要选择关联层级、数据库证据和验证路线时读取[互作证据与建模](references/互作证据与建模.md)。交付经过混杂控制的关联、方向性假设、功能通路、证据来源、敏感性分析和可实验验证的候选。

数据库共现、文献共现、代谢物互补和统计关联属于不同证据层级。只有存在时间顺序、扰动、遗传工具或实验验证时，才可谨慎讨论因果方向。
