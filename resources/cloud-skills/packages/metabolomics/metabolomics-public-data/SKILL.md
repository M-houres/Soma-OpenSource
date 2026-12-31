---
name: "代谢组公共数据库检索"
displayName: "代谢组公共数据库检索"
description: "当用户需要在 HMDB、MetaboLights、Metabolomics Workbench、GNPS 等资源中查找代谢物、参考谱图或可复用研究，并核对版本与许可时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0578"
    group: "代谢组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metabolomics/0.3.0/package.tar.gz"
      commit: "3404755c5854aaacf3a0626b67aba5d14c5f8ef6e7c89af1e155eba09e168df4"
      kind: soma-import
    references: []
  source:
    package: "08 代谢组学"
    sourceId: "metabolomics-public-data"
    legacyId: "codar-metabolomics-skill-de77e184e99c"
---

# 代谢组公共数据库检索

> Soma 云市场技能 · SOMA-SK-0578 · 代谢组学

## 先区分查询对象

查询可以是化合物身份、参考 MS/MS 谱图，或公开研究数据。分别收集名称/稳定 ID/结构、m/z 与 adduct/碰撞能，或物种、基质、平台和实验条件。

## 检索步骤

1. 规范化名称、分子式、InChIKey、SMILES 及 HMDB/KEGG/ChEBI 等 ID，保留盐型和立体化学差异。
2. 化合物检索核对结构与同义词；谱图检索匹配极性、adduct、仪器和碰撞条件。
3. 研究检索核对样本数、对照、原始文件、元数据、处理方式和许可，而非只看摘要。
4. 记录数据库、版本或查询日期、过滤条件和所有稳定标识。
5. 对重复项目、同一队列和来自预测的谱图单独标注。

## 交付标准

返回候选化合物/谱图/项目、直接匹配依据、冲突、许可、下载内容及缺失信息。数据库条目是证据来源，不自动提升实验注释等级。
