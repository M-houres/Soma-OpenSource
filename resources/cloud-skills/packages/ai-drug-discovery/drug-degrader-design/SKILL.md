---
name: "靶向蛋白降解剂设计"
displayName: "靶向蛋白降解剂设计"
description: "当用户需要设计PROTAC、分子胶或其他靶向蛋白降解剂，并评估E3连接酶、连接子、三元复合物和细胞降解证据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0665"
    group: "AI 药物发现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-drug-discovery/0.3.0/package.tar.gz"
      commit: "4456c08c75f79a6e7c5962b2f07faef9e9c8aa97af64ac1cf9c937476e9f8c30"
      kind: soma-import
    references: []
  source:
    package: "22 AI药物发现"
    sourceId: "drug-degrader-design"
    legacyId: "codar-ai-drug-discovery-skill-8c038dcfa7a1"
---

# 靶向蛋白降解剂设计

> Soma 云市场技能 · SOMA-SK-0665 · AI 药物发现

## 选择降解机制

先区分二价PROTAC与分子胶路线，确认目标蛋白、E3连接酶、目标细胞中的表达与亚细胞定位，以及已有配体的结合位点和可衍生出口。两类分子不能按同一设计逻辑处理。

## PROTAC设计

1. 分别验证靶蛋白配体和E3配体的结合与可修饰位置，避免连接子破坏关键相互作用。
2. 枚举连接子长度、刚柔性、极性和连接几何，用三元复合物模型评估可形成性与潜在协同性，但不把对接分数当降解证据。
3. 同时优化溶解度、渗透、稳定性和暴露；警惕高分子量、钩效应以及E3或组织表达限制。

## 分子胶与实验判定

分子胶候选需证明诱导或稳定新的蛋白互作。两条路线都要依次验证结合、三元复合物/泛素化、DC50、Dmax、时间过程、蛋白酶体依赖性、选择性和功能救援。

## 交付

交付设计系列、连接位点或诱导互作假设、三元复合物证据、ADME风险、合成与分阶段实验。结合、泛素化和降解是不同层级，必须分别报告。
