---
name: "全原子蛋白与复合物设计"
displayName: "全原子蛋白与复合物设计"
description: "用于包含蛋白、配体、核酸或共价环境的全原子条件生成与设计；当传统骨架设计无法表达复杂化学约束时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0624"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-b01-t04"
---

# 全原子蛋白与复合物设计

> Soma 云市场技能 · SOMA-SK-0624 · 结构生物学

1. 明确所有实体、化学结构、键级、修饰、化学计量和必须满足的几何约束。
2. 生成前检查输入可解析性与靶标构象，分别记录条件、采样数量和随机种子。
3. 对生成结果检查化学有效性、原子碰撞、键几何、界面置信和多次采样一致性。
4. 使用独立结构预测、能量评估和序列风险过滤，不能用同一模型自评作为唯一证据。
5. 输出候选结构、序列、化学约束、筛选明细和失败类型。

复杂配体与共价体系的模型适用域有限；最终必须用物理实验确认结构和功能。
