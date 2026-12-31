---
name: "三维构象与形状相似性"
displayName: "三维构象与形状相似性"
description: "当用户需要生成分子三维构象集合、进行能量优化，或开展三维形状与静电相似性搜索时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0637"
    group: "AI 药物发现"
    phase: "validate"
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
    sourceId: "chemistry-conformer-shape"
    legacyId: "codar-ai-drug-discovery-skill-3b970ca3787a"
---

# 三维构象与形状相似性

> Soma 云市场技能 · SOMA-SK-0637 · AI 药物发现

## 构象任务设置

说明下游是对接、3D-QSAR、骨架跃迁还是形状筛选，并确定要保留的立体异构、质子化和互变异构状态。柔性环、大环和金属配合物不能套用普通小分子默认方案。

## 生成与筛选

1. 为每个化学状态生成足够多的三维构象，固定随机种子；记录构象生成算法、采样上限和失败原因。
2. 使用适用的力场或半经验方法优化，检查原子价态、手性保持、环闭合和明显碰撞；能量不可比的状态分开处理。
3. 按相对能量窗与重原子RMSD聚类去冗余，保留每个主要构象簇代表，而不是只留全局最低能构象。
4. 形状筛选同时报告查询构象、最佳对齐、形状重叠、静电相似和候选构象覆盖；用二维相似性标记真正的骨架跃迁。
5. 用已知结合构象或活性/诱饵集合验证采样与排名，检查候选是否依赖单一不可信构象。

## 交付

交付带化学状态标识的构象集、能量与RMSD簇、形状/静电排名、对齐文件和参数。溶液最低能构象不必等于结合构象，三维相似也不能单独证明药理等效。
