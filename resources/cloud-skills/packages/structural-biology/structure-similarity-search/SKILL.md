---
name: "蛋白质结构相似性搜索"
displayName: "蛋白质结构相似性搜索"
description: "用于Foldseek快速搜索结构同源、远缘折叠和候选模板；当序列相似度不足或需要大规模结构比对时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0611"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-similarity-search"
    legacyId: "codar-structural-biology-skill-d86f85ae926d"
---

# 蛋白质结构相似性搜索

> Soma 云市场技能 · SOMA-SK-0611 · 结构生物学

1. 检查查询结构链、残基范围和低置信区，必要时按结构域拆分。
2. 选择与问题匹配的PDB、AlphaFold或自建数据库，并记录版本。
3. 综合E值、覆盖度、TM-score、序列一致性和对齐区域，而非只取最高分命中。
4. 对重复链、同源家族和低复杂区域去冗余，使用结构叠合复核关键候选。
5. 输出排序命中、对齐坐标、候选功能与可信边界。

结构相似可提示共同折叠，不自动代表相同功能或相同底物特异性。
