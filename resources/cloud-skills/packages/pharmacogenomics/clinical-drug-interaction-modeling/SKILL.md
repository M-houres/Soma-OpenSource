---
name: "药物相互作用与PK-PD建模"
displayName: "药物相互作用与PK-PD建模"
description: "当用户需要评估多药CYP与转运体相互作用，或联合暴露和药效终点建立PK-PD模型时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0876"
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
    sourceId: "clinical-drug-interaction-modeling"
    legacyId: "codar-pharmacogenomics-skill-f598ea0758c7"
---

# 药物相互作用与PK-PD建模

> Soma 云市场技能 · SOMA-SK-0876 · 药物基因组学

先分别列出受害药、施害药、代谢酶、转运体、给药时间、剂量、肝肾功能和药物基因型。药物基因型影响基础代谢能力，但不能替代抑制、诱导、竞争底物和疾病状态的评估。

DDI 证据按体外机制、临床暴露变化、标签或指南和真实世界结果分层。PK-PD 建模先定义结构模型、观察模型、协变量和终点时间关系；若只有少量汇总数据，应限制为机制评估或情景模拟，不能伪装成群体模型。

需要组织 CYP/转运体证据、暴露变化和模型诊断时读取[相互作用与建模规范](references/相互作用与建模规范.md)。交付作用方向、证据等级、预期暴露变化、基因型修饰、模型参数、不确定性和需要监测的终点。

任何剂量建议都必须引用适用指南或经验证模型，并由临床专业人员复核；模型预测不能自动成为处方指令。
