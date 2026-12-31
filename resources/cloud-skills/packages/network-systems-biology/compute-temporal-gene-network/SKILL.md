---
name: "时序基因调控网络"
displayName: "时序基因调控网络"
description: "用于带时间点或轨迹顺序的表达数据推断动态调控关系；当用户关心调控先后、状态转换或延迟效应时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0516"
    group: "网络与系统生物学"
    phase: "report"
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
    sourceId: "compute-temporal-gene-network"
    legacyId: "codar-network-systems-biology-skill-643ce863bac0"
---

# 时序基因调控网络

> Soma 云市场技能 · SOMA-SK-0516 · 网络与系统生物学

1. 明确真实时间、采样间隔、重复个体和批次；伪时间应与真实纵向数据分开解释。
2. 对缺失时间点和不等间隔选择合适模型，保留个体内相关结构。
3. 比较动态贝叶斯网络、状态空间或滞后回归，限制候选边数以适配样本量。
4. 通过置换时间标签、留一时间点和重采样检查边方向与延迟的稳定性。
5. 输出分阶段网络、边出现时间、稳定性和关键转换节点。

时间先后提升方向判断但仍不自动证明因果；采样频率不足时必须降低时序结论强度。
