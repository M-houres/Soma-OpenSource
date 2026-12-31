---
name: "化合物商业可获得性检索"
displayName: "化合物商业可获得性检索"
description: "当用户需要查找化合物供应商、货号、实时库存与价格，寻找可购买类似物，或构建可采购虚拟化合物库时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0644"
    group: "AI 药物发现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-drug-discovery/0.3.0/package.tar.gz"
      commit: "4456c08c75f79a6e7c5962b2f07faef9e9c8aa97af64ac1cf9c937476e9f8c30"
      kind: soma-import
    references: []
  source:
    package: "22 AI药物发现"
    sourceId: "chemistry-commercial-availability"
    legacyId: "codar-ai-drug-discovery-skill-2746f9c90ed8"
---

# 化合物商业可获得性检索

> Soma 云市场技能 · SOMA-SK-0644 · AI 药物发现

## 采购对象

以经过身份核对的准确结构为起点，明确母体/盐型、立体化学、纯度、包装规格、数量、交付地区和时间要求。若允许替代物，先定义必须保留的子结构与最大差异。

## 实时检索

1. 交叉查询多个供应商或聚合目录，用结构、InChIKey、CAS与货号核对，避免同名不同物。
2. 区分现货、预计补货、定制合成、虚拟可合成和仅数据库收录；页面上的“可购买”标签不得一概视为库存。
3. 比较价格时统一币种、包装量、纯度、盐型、税费与日期；缺少公开价格时保留“询价”，不自行估算。
4. 记录供应商、货号、结构匹配、规格、库存状态、地区限制、查询时间和可复查链接。
5. 无现货时按关键药效团、官能团和相似性寻找替代物，清楚标出结构差异及对实验可能造成的影响。

## 交付与复核

输出采购候选与替代物表、结构匹配证据、价格/库存日期和不确定项。库存与价格会变化，采购前需由用户复核供应商页面、资质、运输和合规要求。
