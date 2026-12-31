---
name: "结合蛋白生成设计"
displayName: "结合蛋白生成设计"
description: "用于围绕靶表面生成蛋白骨架、序列化并筛选结合蛋白；当用户要设计新的蛋白结合剂或界面时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0623"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "rfdiffusion"
---

# 结合蛋白生成设计

> Soma 云市场技能 · SOMA-SK-0623 · 结构生物学

1. 准备靶标构象并定义热点、禁区、允许接触面和期望骨架长度。
2. 用RFdiffusion或BindCraft生成多样骨架，记录随机种子、contig与对称约束。
3. 对骨架进行序列设计和复合物回折叠，检查界面PAE、形状互补、埋藏面积和碰撞。
4. 去除高度相似候选，加入单体稳定性、非特异疏水面、聚集和表达风险筛选。
5. 输出多指标候选集、结构、序列、设计轨迹和实验验证优先级。

计算设计只产生候选，不得把预测界面分数直接表述为亲和力或实验成功率。
