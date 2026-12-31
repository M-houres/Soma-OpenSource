---
name: "放射组学特征提取与建模"
displayName: "放射组学特征提取与建模"
description: "当用户需要设计或审核从影像ROI提取放射组学特征并建立临床预测模型的流程时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0986"
    group: "医学影像与智能"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "20-ai-medical-imaging-ai-feature-extraction"
---

# 放射组学特征提取与建模

> Soma 云市场技能 · SOMA-SK-0986 · 医学影像与智能

输入包括原始影像、ROI、spacing、重建参数和结局。先固定重采样、强度离散化、归一化和 PyRadiomics/IBSI 设置；二维、三维和滤波特征不能无说明混用。

在标注者、重分割、重采样和扫描条件变化下评估特征稳定性。低稳定或与体积几乎等价的特征应识别出来。患者级拆分后，在训练折内完成缺失处理、标准化、相关过滤、特征选择和调参。

比较仅临床、仅体积和完整放射组学模型，报告独立测试的区分度、校准和净获益。交付 ROI 质量、参数文件、特征字典、稳定性、模型和验证结果。小样本高维结果没有独立验证时只能称探索性。
