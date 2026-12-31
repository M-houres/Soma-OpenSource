---
name: "蛋白质结构质量评估"
displayName: "蛋白质结构质量评估"
description: "用于实验或预测蛋白结构的几何、立体化学、模型—数据一致性和局部置信度检查；当模型要进入下游分析时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0613"
    group: "结构生物学"
    phase: "qc"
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
    sourceId: "structure-quality-assessment"
    legacyId: "codar-structural-biology-skill-c52eb09a0d86"
---

# 蛋白质结构质量评估

> Soma 云市场技能 · SOMA-SK-0613 · 结构生物学

1. 区分X射线、冷冻电镜、NMR和预测模型，选择对应质量指标。
2. 检查Ramachandran、键长键角、侧链构象、碰撞和链断裂，并定位到具体残基。
3. 实验结构结合分辨率、R值或地图拟合；预测结构结合pLDDT、PAE和模型间一致性。
4. 对活性位点、界面和突变位点单独评估，不能只报告全局平均质量。
5. 输出问题清单、严重度、可修复建议和下游适用性结论。

质量分数不能证明生物构象正确；局部缺陷可能比全局评分更影响具体任务。
