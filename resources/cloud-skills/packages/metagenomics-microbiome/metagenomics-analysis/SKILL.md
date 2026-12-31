---
name: "宏基因组端到端分析"
displayName: "宏基因组端到端分析"
description: "用于把宏基因组研究从原始读段质控串联到物种、功能、耐药和统计解释；当用户需要完整而非单点流程时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0704"
    group: "宏基因组与微生物组"
    phase: "qc"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "metagenomics-analysis"
---

# 宏基因组端到端分析

> Soma 云市场技能 · SOMA-SK-0704 · 宏基因组与微生物组

1. 先定义研究问题、对照、重复、批次、主要终点和允许的推断边界。
2. 完成原始质控、宿主去除、污染审计与样本排除记录，再并行规划读段分类和组装路线。
3. 物种谱、功能谱、MAG和耐药分析分别保留数据库版本与中间质量指标。
4. 统计模型纳入组成性、批次、协变量和重复测量，多重比较统一校正。
5. 交叉核对不同路线的一致结果，并把数据库缺口、低深度和污染风险写入结论。

输出数据流图、样本质控表、结果矩阵、统计模型和可复现参数；任何机制性结论均需外部或实验验证。
