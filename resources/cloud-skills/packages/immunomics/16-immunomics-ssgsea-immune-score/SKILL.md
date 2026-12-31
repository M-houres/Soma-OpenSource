---
name: "免疫评分与检查点关联"
displayName: "免疫评分与检查点关联"
description: "用于ssGSEA免疫评分、免疫检查点表达及其与细胞浸润或临床特征的关联；当用户需要描述免疫状态而非直接预测疗效时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0770"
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
    sourceId: "16-immunomics-ssgsea-immune-score"
---

# 免疫评分与检查点关联

> Soma 云市场技能 · SOMA-SK-0770 · 免疫组学

1. 锁定免疫基因集版本并审核是否与物种、组织和平台适配。
2. 在统一表达尺度上计算样本级分数，检查批次、肿瘤纯度和总体表达量影响。
3. 检查点基因关联使用预设模型，纳入癌种、分期和临床协变量并校正多重检验。
4. 分别报告相关系数、效应量和分组差异，避免对相关网络作因果解读。
5. 输出评分矩阵、基因集、模型公式、完整结果和稳健性分析。

高免疫分数或高PD-L1表达不自动等同于免疫治疗获益。
