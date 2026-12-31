---
name: "scVI单细胞概率建模"
displayName: "scVI单细胞概率建模"
description: "当用户需要使用 scVI、scANVI 或 totalVI 对单细胞计数进行概率表征、半监督标签迁移或 RNA-蛋白联合建模时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0448"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "single-cell-probabilistic-modeling"
    legacyId: "codar-single-cell-virtual-cell-skill-7910253608ac"
---

# scVI单细胞概率建模

> Soma 云市场技能 · SOMA-SK-0448 · 单细胞与虚拟细胞

## 选择正确模型

- 无标签 RNA 计数表征与批次建模使用 scVI。
- 有部分可信标签并需要半监督注释时考虑 scANVI。
- CITE-seq RNA 与蛋白联合建模使用 totalVI。

需要原始整数计数、batch_key、供体、条件、标签和技术协变量；条件不能误填为要消除的批次。

## 训练和验证

1. 检查类别字段、稀有批次和计数层，划分训练与验证细胞，并避免供体泄漏到外部性能评估。
2. 固定软件、架构、随机种子和训练停止规则；保存模型而不只保存潜空间。
3. 查看训练/验证 ELBO、后验和批次混合，同时检查已知细胞类型、稀有群及条件信号是否保留。
4. 比较不同种子或潜变量维数；潜空间变化较大时不要依赖单次 UMAP。
5. 下游差异使用模型支持的方法并在供体层验证，不能直接把细胞后验当独立重复。

## 交付与边界

交付模型、潜变量、所用数据层、分类字段、训练诊断和适用域。生成或去噪表达是模型估计，不等于重新测得的分子数。
