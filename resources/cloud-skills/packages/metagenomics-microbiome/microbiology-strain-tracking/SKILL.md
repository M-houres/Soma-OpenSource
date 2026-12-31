---
name: "菌株追踪与传播分析"
displayName: "菌株追踪与传播分析"
description: "用于样本间菌株相似性、定植持续性和潜在传播链分析；当用户有纵向、家庭、医院或暴发队列时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0729"
    group: "宏基因组与微生物组"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metagenomics-microbiome/0.3.0/package.tar.gz"
      commit: "155c29260681d5217d4e203a19a7a309b541815290f85472b947f8d150cc4696"
      kind: soma-import
    references: []
  source:
    package: "09 宏基因组与微生物组"
    sourceId: "microbiology-strain-tracking"
    legacyId: "codar-metagenomics-microbiome-skill-74ef037207b6"
---

# 菌株追踪与传播分析

> Soma 云市场技能 · SOMA-SK-0729 · 宏基因组与微生物组

1. 确认目标物种、样本时间、宿主关系、测序深度和可能的批次或污染来源。
2. 选择核心SNP、基因组ANI或菌株标记方法，并统一参考基因组与可比较区域。
3. 过滤混合定植和低覆盖样本，报告可调用位点比例，不用缺失值制造近似。
4. 用时间、地点和流行病学关系解释遗传距离，设置来自同队列的经验阈值。
5. 输出距离矩阵、聚类或系统树、时间线和证据等级。

遗传近似只能支持潜在关联，不能单独证明传播方向或排除未采样中间宿主。
