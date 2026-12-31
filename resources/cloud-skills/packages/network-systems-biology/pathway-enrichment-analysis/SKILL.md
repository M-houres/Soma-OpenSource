---
name: "通路与功能富集分析"
displayName: "通路与功能富集分析"
description: "用于基因、蛋白或代谢物列表的GO、KEGG、Reactome等过度富集分析；当用户已有候选特征集合和明确背景集时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0525"
    group: "网络与系统生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "pathway-enrichment-analysis"
---

# 通路与功能富集分析

> Soma 云市场技能 · SOMA-SK-0525 · 网络与系统生物学

1. 统一标识和物种，建立真正被检测到的背景集，不默认使用全基因组。
2. 选择与数据类型相符的数据库版本，处理一对多映射并记录未注释比例。
3. 进行过度富集并校正多重检验，同时报告命中数、背景数、效应和FDR。
4. 合并高度重叠的术语，用核心命中基因解释而非逐条复述通路名称。
5. 输出完整结果、冗余整理、数据库版本和可复现输入集。

富集表示候选集合中的过度代表，不证明通路被激活，也不应从挑选后的几个术语反推假设。
