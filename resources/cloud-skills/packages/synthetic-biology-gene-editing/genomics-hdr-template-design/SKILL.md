---
name: "HDR供体模板设计"
displayName: "HDR供体模板设计"
description: "当用户需要为CRISPR点突变、标签或片段敲入选择供体形式并设计同源臂与鉴定方案时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0686"
    group: "合成生物学与基因编辑"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-synthetic-biology/0.3.0/package.tar.gz"
      commit: "3d552376b34f2999c685788f11e8fea68b7cd02e70ca6ca90d3ed7ceca3a963b"
      kind: soma-import
    references: []
  source:
    package: "26 合成生物学"
    sourceId: "genomics-hdr-template-design"
    legacyId: "codar-synthetic-biology-skill-9e2a7f80fa36"
---

# HDR供体模板设计

> Soma 云市场技能 · SOMA-SK-0686 · 合成生物学与基因编辑

## 选择供体形式

取得同一参考版本上的目标序列、期望改变、导向RNA/PAM和切口、插入长度、细胞背景、交付方式与鉴定限制。小改动可评估 ssODN；较大片段通常需要线性 dsDNA 或质粒供体，选择依据要写明。

## 设计要点

- 让期望改变与切口位置合理接近，按供体类型和实验体系确定同源臂。
- 检查重复、极端 GC、结构变异和难合成区域，明确供体方向。
- 在不改变目标功能的前提下破坏 PAM 或种子区，避免正确敲入后再次切割。
- 核对编码阅读框、剪接、调控元件和标签连接肽；所有附带无声变异单独列出。
- 设计跨左右连接点、外侧基因组和野生型等位基因的鉴定，引物不能全部落在供体内部。

## 输出与限制

交付完整供体序列、同源臂边界、方向、PAM阻断、预期等位基因和鉴定方案。HDR效率依赖细胞周期、递送和位点，序列设计只能提高可行性，不能承诺编辑成功或克隆纯合。
