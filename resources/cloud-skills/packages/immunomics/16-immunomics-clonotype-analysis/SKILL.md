---
name: "免疫受体库多样性与克隆追踪"
displayName: "免疫受体库多样性与克隆追踪"
description: "用于比较TCR/BCR克隆多样性、扩增、共享和纵向持续性；当用户已有标准化克隆型表和样本元数据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0759"
    group: "免疫组学"
    phase: "report"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "16-immunomics-clonotype-analysis"
---

# 免疫受体库多样性与克隆追踪

> Soma 云市场技能 · SOMA-SK-0759 · 免疫组学

1. 确认样本深度、组织、时间、链和克隆型定义一致，低深度样本单独处理。
2. 报告丰富度、Shannon、Simpson、克隆度与克隆大小分布，并用下采样或覆盖校正比较。
3. 追踪共享克隆时区分完全序列一致、相似CDR3和公共克隆，记录匹配规则。
4. 纵向分析使用个体内模型，评估扩增、消失与新出现克隆的技术检测概率。
5. 输出多样性、重叠、克隆轨迹、置信区间和敏感性分析。

读数增加不一定代表细胞数增加；PCR扩增、采样深度和组织迁移均可影响观察。
