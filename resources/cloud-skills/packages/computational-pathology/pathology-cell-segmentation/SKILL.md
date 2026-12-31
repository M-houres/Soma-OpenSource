---
name: "Cellpose细胞与细胞核分割"
displayName: "Cellpose细胞与细胞核分割"
description: "当用户需要在荧光或明场显微图像中使用Cellpose分割细胞或细胞核并提取形态指标时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1004"
    group: "计算病理"
    phase: "analyze"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "pathology-cell-segmentation"
    legacyId: "codar-ai-medical-imaging-skill-1434076691ef"
---

# Cellpose细胞与细胞核分割

> Soma 云市场技能 · SOMA-SK-1004 · 计算病理

先明确目标是细胞核、整细胞还是特定组织结构，并检查通道、像素尺寸、维度和代表性标注。nuclei、cyto 等预训练模型的适用对象不同。

在少量涵盖密集、稀疏、弱信号和边界区域的视野上选择模型、通道、直径和 flow/cell probability 阈值。三维数据要确认 z 间距与各向异性，不能把每层独立分割后直接称为 3D 细胞。

质量评价同时包含人工抽查和匹配标注的 IoU、precision/recall 或对象级指标，重点统计过分割、欠分割和粘连。参数定稿后再批量运行。

交付实例 mask、对象表、使用的 Cellpose 模型与参数、失败视野和代表性叠加图。形态或强度统计应以生物学样本而非单个细胞作为条件比较单位。
