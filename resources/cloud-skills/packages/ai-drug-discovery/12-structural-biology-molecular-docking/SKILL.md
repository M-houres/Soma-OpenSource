---
name: "经典蛋白质-配体分子对接"
displayName: "经典蛋白质-配体分子对接"
description: "用于Vina等经典方法的蛋白质—小分子对接、姿势筛选和相互作用复核；当用户有受体结构、配体和候选结合位点时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0657"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-molecular-docking"
---

# 经典蛋白质-配体分子对接

> Soma 云市场技能 · SOMA-SK-0657 · AI 药物发现

1. 处理受体结构、活性位点质子化、金属和关键水；枚举合理的配体质子化、互变和立体异构体。
2. 按工具要求准备电荷和格式；使用Vina时检查PDBQT、搜索网格、评分函数、搜索强度与随机种子。用已知配体重对接或诱饵验证对接盒和参数，再开展候选对接。
3. 保留多个独立姿势，检查碰撞、关键相互作用、配体应变和口袋覆盖。
4. 评分只用于同一设置下排序；必要时使用共识、重评分或短模拟检验稳定性。
5. 输出姿势、参数、验证结果、相互作用表和失败候选。

对接分数不是结合自由能，也不能单独证明活性、选择性或临床效果；金属、共价和高度柔性体系需要专门模型。
