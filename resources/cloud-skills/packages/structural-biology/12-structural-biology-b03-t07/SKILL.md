---
name: "蛋白质溶解度优化"
displayName: "蛋白质溶解度优化"
description: "用于基于序列和结构识别聚集风险、设计表面突变并兼顾稳定性与功能；当用户遇到表达、沉淀或可溶性问题时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0620"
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
    sourceId: "12-structural-biology-b03-t07"
---

# 蛋白质溶解度优化

> Soma 云市场技能 · SOMA-SK-0620 · 结构生物学

1. 区分表达不足、错误折叠、包涵体、纯化沉淀和高浓度聚集，收集缓冲液与构建设计信息。
2. 标记暴露疏水斑块、未配对半胱氨酸、极端电荷、柔性末端和已知功能界面。
3. 优先设计远离核心与功能位点的少量表面突变，并同时评估稳定性、聚集和表达风险。
4. 用回折叠或结构模型复核候选，设计单突变与组合突变的分阶段实验。
5. 输出候选突变、预期机制、风险冲突和验证顺序。

溶解度受宿主、温度、标签和缓冲条件影响；序列优化不能替代并行工艺条件筛选。
