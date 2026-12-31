---
name: "肿瘤抗原与表位预测"
displayName: "肿瘤抗原与表位预测"
description: "用于从体细胞变异、融合、异常剪接或肿瘤抗原生成并筛选候选表位；当用户需要个体化新抗原或疫苗候选时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0773"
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
    sourceId: "16-immunomics-tumor-antigen-prediction"
---

# 肿瘤抗原与表位预测

> Soma 云市场技能 · SOMA-SK-0773 · 免疫组学

1. 整合高可信体细胞事件、HLA分型、肿瘤表达、纯度和克隆性，排除正常来源与CHIP。
2. 正确重建突变蛋白或融合断点序列，生成覆盖事件的候选肽。
3. 综合MHC结合/呈递、等位基因表达、突变特异性、克隆性和正常组织安全性排序。
4. 对野生型肽进行对照，标记相似人类蛋白和潜在脱靶风险。
5. 输出候选肽、HLA限制、证据分项、优先级和验证设计。

计算排名不能证明免疫原性或治疗有效性；候选需经质谱、结合与T细胞功能实验验证。
