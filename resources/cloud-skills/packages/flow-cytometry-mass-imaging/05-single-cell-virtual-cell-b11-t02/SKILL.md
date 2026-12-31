---
name: "高维流式细胞聚类与表型鉴定"
displayName: "高维流式细胞聚类与表型鉴定"
description: "用于高参数流式或CyTOF数据的降维、无监督聚类、亚群注释和可视化；当传统门控无法覆盖复杂细胞状态时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0113"
    group: "流式与质谱成像"
    phase: "qc"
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
    sourceId: "05-single-cell-virtual-cell-b11-t02"
---

# 高维流式细胞聚类与表型鉴定

> Soma 云市场技能 · SOMA-SK-0113 · 流式与质谱成像

1. 完成FCS质控、补偿/归一化、变换和基础活细胞/单细胞筛选。
2. 选择用于聚类的表型标记，排除仅用于功能读出的通道并说明下采样策略。
3. 用FlowSOM、Phenograph等聚类，系统比较随机种子、簇数和分辨率稳定性。
4. UMAP/t-SNE仅用于可视化；亚群注释依据标记表达、已知谱系和人工复核。
5. 输出细胞簇、元簇、标记热图、注释依据和稳定性。

二维图上的距离不是定量生物距离；稀有簇需排除批次、死细胞和技术伪影。
