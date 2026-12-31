---
name: "冷冻电镜结构数据检索"
displayName: "冷冻电镜结构数据检索"
description: "用于检索EMDB、PDB中的冷冻电镜密度图、原子模型和实验元数据；当用户需要复用或评估cryo-EM结构时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0616"
    group: "结构生物学"
    phase: "acquire"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-cryoem-search"
    legacyId: "codar-structural-biology-skill-38610a393efc"
---

# 冷冻电镜结构数据检索

> Soma 云市场技能 · SOMA-SK-0616 · 结构生物学

1. 按靶标、复合物组成、状态和物种检索，并关联EMDB图谱与PDB模型。
2. 核对全局与局部分辨率、粒子数、对称性、掩膜、地图锐化和验证报告。
3. 检查构象状态、配体、缺失亚基和模型到地图的拟合，不只比较名义分辨率。
4. 下载原始或处理后地图时保留标识、版本、像素大小和轮廓建议。
5. 输出结构—地图对应表、质量摘要和最适合目标任务的候选。

局部分辨率较差区域不应支持原子级结论；不同处理地图的轮廓值不能机械横向比较。
