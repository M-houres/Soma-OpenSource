---
name: "患者分层与精准治疗匹配"
displayName: "患者分层与精准治疗匹配"
description: "当用户需要整合分子、临床和治疗信息划分患者亚组、风险层级或治疗决策组时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0944"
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
    sourceId: "18-precision-medicine-patient-stratification"
---

# 患者分层与精准治疗匹配

> Soma 云市场技能 · SOMA-SK-0944 · 精准医学

先确定分层用途：描述疾病亚型、预测自然结局，还是寻找治疗效应不同的人群。用途不同，所需数据和验证也不同。

描述性聚类应在不使用结局的情况下建立，报告距离、特征处理、簇数选择和重采样稳定性。风险分层要在独立数据中校准。治疗匹配不能仅凭某亚组预后较差；必须有治疗—亚组交互、可信机制或外部证据支持。

检查患者级数据拆分、缺失、中心/批次、亚组最小规模和关键特征是否可在真实场景测量。交付每个亚组的定义、规模、稳定性、与结局或治疗的证据和未决条件。输出可供临床讨论，但不生成个体处方。
