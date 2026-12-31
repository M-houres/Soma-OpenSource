---
name: "诊断生物标志物性能评估"
displayName: "诊断生物标志物性能评估"
description: "当用户需要评估诊断试验或诊断生物标志物的灵敏度、特异度、预测值、似然比、ROC/AUC或阈值时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0949"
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
    sourceId: "18-precision-medicine-diagnostic-biomarker"
---

# 诊断生物标志物性能评估

> Soma 云市场技能 · SOMA-SK-0949 · 精准医学

先定义目标疾病状态、参考标准、目标人群、采样时点以及指数试验是否在不知道参考结果时判读。病例—健康对照设计常高估真实临床性能，应说明受试者谱差异。

连续标志物先保留完整分布和 ROC，不根据同一数据反复挑“最佳阈值”。预设阈值上给出灵敏度、特异度、阳/阴性预测值、似然比和区间；预测值必须结合研究中的患病率及目标场景解释。

处理不确定参考标准、无法判定结果和验证偏倚时，列出纳入/排除人数。比较两个检测需要配对方法。交付 2×2 表、性能指标、阈值、受试者流转和误判案例；AUC 高不等于已具备临床效用。
