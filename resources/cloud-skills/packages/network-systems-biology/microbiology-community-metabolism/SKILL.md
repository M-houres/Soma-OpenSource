---
name: "微生物群落代谢网络"
displayName: "微生物群落代谢网络"
description: "用于由MAG或菌株模型构建群落代谢互作网络并分析交叉喂养；当用户研究菌群功能分工或代谢依赖时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0529"
    group: "网络与系统生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "microbiology-community-metabolism"
    legacyId: "codar-network-systems-biology-skill-2f6098b9f026"
---

# 微生物群落代谢网络

> Soma 云市场技能 · SOMA-SK-0529 · 网络与系统生物学

1. 审核每个基因组的完整度、污染、代谢模型覆盖和培养基条件。
2. 分别校验单菌模型的质量守恒、堵塞反应与生长可行性，再组合群落模型。
3. 明确共享环境、摄取上限和丰度约束，比较多种环境条件而非只跑一个默认培养基。
4. 识别潜在交叉喂养代谢物和必需伙伴，并用反应敲除或约束敏感性验证。
5. 输出物种—代谢物网络、通量范围、关键假设和不可辨识部分。

模型通量是约束下的可行解，不是直接测得的分泌速率；需要代谢组或培养实验验证。
