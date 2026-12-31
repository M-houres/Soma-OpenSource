---
name: "药物基因组证据检索"
displayName: "药物基因组证据检索"
description: "用于检索基因—药物关系、变异注释、药品标签和指南证据；当用户询问某基因型与药物的已知关联时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0862"
    group: "药物基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-pharmacogenomics/0.3.0/package.tar.gz"
      commit: "1990dbaff1d87043c6dc4ab01d9d7470587db43676ed5500b0e5ba1d3c2aa086"
      kind: soma-import
    references: []
  source:
    package: "17 药物基因组学"
    sourceId: "clinical-pharmacogenomic-evidence"
    legacyId: "codar-pharmacogenomics-skill-d7e79be5f985"
---

# 药物基因组证据检索

> Soma 云市场技能 · SOMA-SK-0862 · 药物基因组学

1. 规范化基因、变异、星等位基因、药物和表型，确认人群与临床场景。
2. 从ClinPGx、PharmGKB及相关原始来源分开收集临床注释、变异注释、药品标签和指南，记录证据等级与更新时间。
3. 关键建议回到CPIC、DPWG、监管标签或原始研究，不依赖聚合摘要单独决策。
4. 处理方向冲突时比较终点、剂量、合并用药、祖源和研究设计。
5. 输出可审计证据表、结论范围、冲突和需要临床确认的事项。

数据库内容会更新；研究关联不自动等于可执行的处方建议。
