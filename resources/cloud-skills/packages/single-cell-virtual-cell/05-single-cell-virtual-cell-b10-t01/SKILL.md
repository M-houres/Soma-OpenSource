---
name: "CITE-seq分析"
displayName: "CITE-seq分析"
description: "当用户需要联合分析 CITE-seq 的 RNA 与抗体衍生标签，校正 ADT 背景并为每个细胞选择合理的模态权重时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0444"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "05-single-cell-virtual-cell-b10-t01"
---

# CITE-seq分析

> Soma 云市场技能 · SOMA-SK-0444 · 单细胞与虚拟细胞

## 输入与对照

需要 RNA、ADT 和可选 HTO 原始计数，共享条形码，抗体 panel、同型对照或空滴、批次、供体和样本标签。先检查各模态条形码是否一一对应。

## 分开质控，再联合建模

- RNA 按转录组质量处理；ADT 单独检查背景、饱和、零膨胀和异常抗体。
- 根据是否有同型对照和空滴选择 CLR、DSB 或其他背景模型，保留校正前计数。
- HTO demultiplexing 与双细胞判定先完成，无法可靠分配的细胞单独标记。
- 用 WNN 或 totalVI 等整合时，查看不同细胞群的 RNA/ADT 权重，避免低质量模态支配邻域。
- 细胞标签同时参考 RNA marker、表面蛋白和抗体特异性，冲突时保留证据而非强行统一。

## 质控与输出

检查背景抗体、isotype、批次、板效应、RNA—蛋白一致性及双细胞。交付 RNA/ADT 层、校正参数、联合表示、标签和冲突清单；ADT 信号不等于绝对蛋白丰度。
