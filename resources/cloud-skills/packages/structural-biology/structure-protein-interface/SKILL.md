---
name: "蛋白质结构几何与界面分析"
displayName: "蛋白质结构几何与界面分析"
description: "用于测量残基距离、角度、接触、氢键、盐桥和蛋白界面；当用户需要解释突变、复合物或活性位点几何时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0608"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-protein-interface"
    legacyId: "codar-structural-biology-skill-ae07cbb61d9c"
---

# 蛋白质结构几何与界面分析

> Soma 云市场技能 · SOMA-SK-0608 · 结构生物学

1. 确认链、残基编号、构象状态和生物组装体，避免在晶体接触上做功能解释。
2. 明确定义原子选择、距离与角度阈值，并报告周期边界或多模型处理方式。
3. 计算界面面积、接触残基、氢键、盐桥和疏水核心，识别水或金属介导关系。
4. 对预测模型结合界面置信度，对动态体系结合轨迹占有率而非单帧结论。
5. 输出测量表、选择语句、结构快照和不确定区域。

几何接近不等同于相互作用能或功能重要性；关键判断应结合能量与实验数据。
