---
name: "生物网络可视化"
displayName: "生物网络可视化"
description: "用于把PPI、调控、代谢或多组学网络整理为可读的Cytoscape或图形结果；当网络需要布局、注释和发布级展示时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0091"
    group: "可视化与报告"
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
    sourceId: "data-network-visualization"
    legacyId: "codar-network-systems-biology-skill-8ba6335a232b"
---

# 生物网络可视化

> Soma 云市场技能 · SOMA-SK-0091 · 可视化与报告

1. 先确定图要回答的问题，只保留支持该问题的节点、边和属性。
2. 节点大小、颜色、形状与边宽分别绑定一种明确变量，提供图例和缺失值样式。
3. 大网络先按社区或层级汇总，再提供可追溯的局部子图，避免“毛线团”图。
4. 布局固定随机种子，标签只显示重点节点；统计显著性与效应方向不要共用一种视觉编码。
5. 输出节点表、边表、样式映射、布局参数和矢量图。

图形用于呈现而不是替代统计检验；删边和筛节点规则必须在图注中说明。
