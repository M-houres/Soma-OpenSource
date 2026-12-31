---
name: "多组学整合方案设计"
displayName: "多组学整合方案设计"
description: "用于根据科研问题、样本配对情况和终点选择多组学整合策略；当用户尚未确定早期、潜变量、网络或决策级融合方法时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0498"
    group: "多组学整合"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-multi-omics-integration/0.3.0/package.tar.gz"
      commit: "ed72e77cae2f5e3bb961bf97007bbf4bdfe0bf61027c78d681de2743d6c9d352"
      kind: soma-import
    references: []
  source:
    package: "10 多组学整合"
    sourceId: "workflow-multi-omics-design"
    legacyId: "codar-multi-omics-integration-skill-f307fb75a99e"
---

# 多组学整合方案设计

> Soma 云市场技能 · SOMA-SK-0498 · 多组学整合

1. 列出每种组学的样本、特征、批次、缺失模式、时间点和主要终点。
2. 判断样本是否严格配对：配对完整可考虑潜变量或监督整合，样本不重合更适合结果级或网络级整合。
3. 明确目标是分型、预测、机制发现还是数据压缩，再选择MOFA、DIABLO、SNF或分层模型。
4. 预先规定训练验证划分、协变量、性能指标和独立验证，避免方法跑完后再挑终点。
5. 输出整合决策表、数据前提、首选与备选路线以及失败回退方案。

不为了“整合”而强行拼接数据；若单组学已能回答问题，应说明增加组学的预期增益。
