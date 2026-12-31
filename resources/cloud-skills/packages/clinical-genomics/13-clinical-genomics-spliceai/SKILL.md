---
name: "变异致害性与剪接效应预测"
displayName: "变异致害性与剪接效应预测"
description: "用于综合CADD、REVEL、AlphaMissense、SpliceAI等评估错义与潜在剪接变异；当用户需要计算证据而非最终临床分类时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0926"
    group: "临床基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-clinical-genomics/0.3.2/package.tar.gz"
      commit: "9e4056de6beb32a2128edd3b41204b44b282993ae337fbde64276b5136c5fc90"
      kind: soma-import
    references: []
  source:
    package: "13 临床基因组学"
    sourceId: "13-clinical-genomics-spliceai"
---

# 变异致害性与剪接效应预测

> Soma 云市场技能 · SOMA-SK-0926 · 临床基因组学

1. 核对变异表示、参考版本、转录本和蛋白坐标，区分错义、同义、内含子和剪接区。
2. 选择与变异类型适配的模型，记录版本、分数方向、阈值来源和缺失原因。
3. 比较多模型的一致性但避免将相关模型重复计权；结合保守性、结构与基因机制。
4. 剪接候选检查供体/受体、隐匿位点、外显子跳跃和组织表达，并提出RNA验证。
5. 输出分数表、证据冲突、适用域和验证建议。

计算预测只可作为支持性证据，不能单独判定致病或替代ACMG/AMP完整证据框架。
