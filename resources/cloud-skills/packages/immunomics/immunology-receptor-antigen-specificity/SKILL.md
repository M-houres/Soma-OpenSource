---
name: "TCR与BCR抗原特异性预测"
displayName: "TCR与BCR抗原特异性预测"
description: "用于根据受体序列、配对链和已知数据库预测TCR或BCR潜在抗原特异性；当用户要筛选候选受体—抗原关系时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0766"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "immunology-receptor-antigen-specificity"
    legacyId: "codar-immunomics-skill-4237c34f531d"
---

# TCR与BCR抗原特异性预测

> Soma 云市场技能 · SOMA-SK-0766 · 免疫组学

1. 核对受体链配对、CDR3、V/J、物种、HLA背景和抗原表示，去除低质量或非生产性序列。
2. 区分数据库精确匹配、序列相似、结构模型和机器学习预测，保留训练域信息。
3. 对TCR同时考虑HLA限制；对BCR区分线性表位、构象表位和成熟状态。
4. 采用阴性对照、已知阳性和外部验证集评估精确率，避免只给无校准分数。
5. 输出候选配对、证据类型、置信等级和实验验证优先级。

预测特异性不能替代四聚体、结合或功能实验；公共克隆可能产生交叉反应。
