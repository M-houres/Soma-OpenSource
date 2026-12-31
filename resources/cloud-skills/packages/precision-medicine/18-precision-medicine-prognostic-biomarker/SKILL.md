---
name: "多组学生物标志物发现"
displayName: "多组学生物标志物发现"
description: "当用户需要从高维组学或多组学数据中筛选稳定、可复现的候选生物标志物时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0942"
    group: "精准医学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-precision-medicine/0.3.0/package.tar.gz"
      commit: "9e75ce3ddd49c0af7dbcbf33863690f2abd6f200c4f6673ddfc7957a40393fcf"
      kind: soma-import
    references: []
  source:
    package: "18 精准医学"
    sourceId: "18-precision-medicine-prognostic-biomarker"
---

# 多组学生物标志物发现

> Soma 云市场技能 · SOMA-SK-0942 · 精准医学

首先定义标志物用途、样本取得时间和验证终点。诊断、预后与治疗反应标志物不能共用模糊标签。

按患者而非测量值划分发现、调参与验证数据。各组学先独立完成质量控制和批次检查，再按样本 ID 与采样时间对齐；缺少某个组学的样本不能被静默删除。所有归一化、特征筛选和超参数选择只能在训练折内完成。

从简单单组学基线开始，再评价多组学融合是否带来稳定增益。检查特征选择频率、相关特征替代、平台批次、类别不平衡和外部队列可测性。

交付候选特征、测量方法、效应与模型性能、选择稳定性和独立验证结果。没有技术与外部验证的候选应称为探索性发现。
