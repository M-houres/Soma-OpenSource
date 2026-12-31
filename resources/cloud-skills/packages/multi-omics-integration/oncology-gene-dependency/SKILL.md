---
name: "癌症基因依赖性分析"
displayName: "癌症基因依赖性分析"
description: "用于分析DepMap基因效应、药物反应、表达和基因组特征以发现癌细胞依赖；当用户需要靶点或合成致死候选时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0818"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-cancer-genomics/0.3.0/package.tar.gz"
      commit: "1f5480a796f15cfeb5498c720467783cf139394be822ccd022011bb95bffc1bd"
      kind: soma-import
    references: []
  source:
    package: "14 肿瘤基因组学"
    sourceId: "oncology-gene-dependency"
    legacyId: "codar-cancer-genomics-skill-d7bb180eca96"
---

# 癌症基因依赖性分析

> Soma 云市场技能 · SOMA-SK-0818 · 多组学整合

1. 锁定DepMap发布版本、细胞系身份、癌种映射和所用CRISPR或药物数据层。
2. 检查基因效应评分方向、共同必需基因和批次校正，过滤低质量或错配细胞系。
3. 比较目标癌种与其他谱系的选择性，并用表达、突变、CNV或甲基化解释依赖背景。
4. 关联分析控制谱系结构、拷贝数伪影和多重检验，使用独立筛选或药理数据验证。
5. 输出效应分布、选择性、分子关联、稳健性和实验优先级。

细胞系依赖不等同于患者疗效或安全靶点；体内环境与正常组织毒性需另行验证。
