---
name: "GWAS位点到基因优先排序"
displayName: "GWAS位点到基因优先排序"
description: "当用户问疾病关联位点对应哪个基因、最近基因是否可信、该选哪个基因做实验，或想联合QTL、染色质互作和精细定位解释GWAS时使用；不要求知道L2G或增强子术语。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0263"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "genomics-locus-gene-prioritization"
    legacyId: "codar-population-genetics-skill-c907656b2bbb"
---

# GWAS位点到基因优先排序

> Soma 云市场技能 · SOMA-SK-0263 · 群体遗传学

输入应是经过条件分析或精细定位的独立位点/可信集，而不只是 lead SNP。先统一坐标、等位基因、组织和细胞背景。

为每个候选基因并列收集：

- 变异位于基因或调控元件的距离证据；
- eQTL/sQTL 与性状的共定位；
- 增强子—启动子或染色质互作；
- 细胞类型可及性和功能注释；
- 扰动、模型或人类遗传学验证。

建立透明证据矩阵，证据相关或来自同一数据源时不能重复加权。最近基因只是候选之一。交付位点—基因排名、每项证据、冲突和可执行验证实验。

## 识别、执行与自动交付

从“导师让我选基因验证”识别决策，先检查位点/可信集与候选背景；没有遗传数据时只提供证据遴选方案。读[位点到基因操作](references/位点到基因操作.md)，按独立证据类别组织表，不用任意总分掩盖冲突。直接交付可编辑证据矩阵图、区域图和候选验证建议，最近基因作为一种线索而非默认答案。
