---
name: "临床预测模型验证"
displayName: "临床预测模型验证"
description: "当用户需要审核或验证生物医学预测模型的数据泄漏、区分度、校准、临床净获益和可迁移性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0947"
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
    sourceId: "clinical-prediction-validation"
    legacyId: "codar-precision-medicine-skill-a91e53fcf5a4"
---

# 临床预测模型验证

> Soma 云市场技能 · SOMA-SK-0947 · 精准医学

先写清预测对象、预测时点、结局时间窗和模型实际输入。预测时点之后才产生的信息属于泄漏，即使它在数据表中很方便。

## 验证层次

1. 在与开发流程隔离的数据上重现特征处理和预测。
2. 按结局类型评价区分度，同时给出校准截距、斜率和校准图。
3. 在预定阈值上报告敏感度、特异度、预测值或临床决策曲线。
4. 分中心、时间、人群和关键亚组检查可迁移性；必要时区分重新校准与重新训练。

处理删失、竞争风险和缺失时应与目标用途一致。交付验证队列流转、指标及区间、错误案例、校准和净获益。外部 AUC 尚可但校准失败时，不能宣称模型已可直接部署。
