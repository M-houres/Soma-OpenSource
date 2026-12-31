---
name: "药物基因组临床报告"
displayName: "药物基因组临床报告"
description: "用于把PGx检测结果整理成面向临床的基因型、表型、证据和行动提示报告；当分析已完成并需要结构化交付时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0860"
    group: "药物基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-pharmacogenomics/0.3.0/package.tar.gz"
      commit: "1990dbaff1d87043c6dc4ab01d9d7470587db43676ed5500b0e5ba1d3c2aa086"
      kind: soma-import
    references: []
  source:
    package: "17 药物基因组学"
    sourceId: "clinical-pharmacogenomic-report"
    legacyId: "codar-pharmacogenomics-skill-6eaee3ab3fc4"
---

# 药物基因组临床报告

> Soma 云市场技能 · SOMA-SK-0860 · 药物基因组学

1. 列明患者与样本标识、检测方法、覆盖基因/等位基因、参考版本和技术限制。
2. 对每个基因报告基因型或双倍型、功能、表型、置信度和无法判定项。
3. 仅纳入有明确适用药物和证据等级的关联，注明指南、版本、适应证与人群。
4. 将建议写成供临床讨论的剂量、替代药或监测提示，并列出关键非遗传因素。
5. 输出可审计证据表、简明结论、复核建议、更新日期和免责声明。

报告不得包含未经授权的个人基因原始数据或可识别信息；也不得替代处方和遗传咨询。
