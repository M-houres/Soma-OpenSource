---
name: "医学影像模型可信评估"
displayName: "医学影像模型可信评估"
description: "当用户需要审核医学影像模型的数据泄漏、外部验证、校准、不确定性、OOD、可解释性或模型文档时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0988"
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
    sourceId: "imaging-trustworthy-models"
    legacyId: "codar-ai-medical-imaging-skill-f11068c4ce70"
---

# 医学影像模型可信评估

> Soma 云市场技能 · SOMA-SK-0988 · 医学影像与智能

确认模型用途、预测时点、输入要求、目标人群和可采取的临床动作。验证数据必须独立于训练、预训练微调和阈值选择，患者及其派生影像不能跨集合。

评价区分度、校准和目标阈值下的错误代价；分中心、设备、协议、疾病谱和人群亚组报告。外部数据上的性能下降需区分输入漂移、标签差异和真正的泛化失败。

不确定性与 OOD 方法要用已知域外/低质量数据验证拒绝是否有效。热图或特征归因只能用于排查捷径，不能单独证明模型“可解释”。

交付数据谱、性能与区间、校准、亚组/OOD、严重错误和模型卡。达到平均指标不代表可部署；还需明确监测、人工接管和停止使用条件。
