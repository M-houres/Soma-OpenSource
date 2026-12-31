---
name: "华法林基因型指导剂量"
displayName: "华法林基因型指导剂量"
description: "用于结合VKORC1、CYP2C9、CYP4F2和临床因素解释华法林起始剂量模型；当用户明确询问华法林药物基因组剂量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0852"
    group: "药物基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-pharmacogenomics/0.3.0/package.tar.gz"
      commit: "1990dbaff1d87043c6dc4ab01d9d7470587db43676ed5500b0e5ba1d3c2aa086"
      kind: soma-import
    references: []
  source:
    package: "17 药物基因组学"
    sourceId: "17-pharmacogenomics-warfarin-dosing"
---

# 华法林基因型指导剂量

> Soma 云市场技能 · SOMA-SK-0852 · 药物基因组学

1. 核对基因型、祖源、年龄、体重、目标INR、适应证、合并用药和肝肾功能。
2. 确认检测覆盖祖源相关CYP2C9等位基因，未知或低置信基因型不得按参考型处理。
3. 选择经过相应人群验证的指南或剂量模型，保留模型版本和输入项。
4. 将模型结果作为起始讨论范围，并结合INR动态、相互作用和临床监测调整。
5. 输出剂量模型输入、估计范围、证据依据、缺失因素和监测重点。

不得把计算剂量当作处方；实际给药和后续调整必须由临床医生依据INR完成。
