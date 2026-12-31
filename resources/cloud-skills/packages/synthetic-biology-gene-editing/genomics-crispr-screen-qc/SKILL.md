---
name: "CRISPR筛选质量控制"
displayName: "CRISPR筛选质量控制"
description: "当用户需要在命中分析前判断CRISPR筛选文库是否经历覆盖损失、重复失真或生物学信号不足时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0696"
    group: "合成生物学与基因编辑"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-synthetic-biology/0.3.0/package.tar.gz"
      commit: "3d552376b34f2999c685788f11e8fea68b7cd02e70ca6ca90d3ed7ceca3a963b"
      kind: soma-import
    references: []
  source:
    package: "26 合成生物学"
    sourceId: "genomics-crispr-screen-qc"
    legacyId: "codar-synthetic-biology-skill-35225e00444c"
---

# CRISPR筛选质量控制

> Soma 云市场技能 · SOMA-SK-0696 · 合成生物学与基因编辑

## 按阶段定位问题

取得质粒库、感染后、选择后和终点样本的原始读数或计数，连同文库设计、样本表、批次、重复和对照基因集。只检查终点无法定位瓶颈发生在哪一步。

## 四类证据

- **测序与表示度**：比对率、零计数导向RNA、中位深度、Gini和覆盖分布。
- **阶段瓶颈**：比较各阶段导向RNA丢失、丰度偏斜及理论细胞覆盖。
- **重复与批次**：相关性、PCA、效应方向和运行/培养批次。
- **生物学动态范围**：必需与非必需基因分离、阴性对照分布及预期阳性恢复。

同时检查Cas切割毒性、拷贝数效应和异常样本是否可由实验记录解释。批次校正不能修复已经丢失的文库成员。

## 质量结论

对每个样本和阶段给出“可用、限制使用、可挽救、建议重做”及理由，说明允许的下游模型。交付原始指标、诊断图、瓶颈来源和处置方案；未通过质量门的数据不进入正式命中解释。
