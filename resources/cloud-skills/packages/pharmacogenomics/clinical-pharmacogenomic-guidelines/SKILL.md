---
name: "CPIC与DPWG用药指南解释"
displayName: "CPIC与DPWG用药指南解释"
description: "用于将CPIC或DPWG药物基因组指南映射到患者基因型、表型和具体药物；当用户需要解释而非自行发明剂量规则时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0864"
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
    sourceId: "clinical-pharmacogenomic-guidelines"
    legacyId: "codar-pharmacogenomics-skill-7de8bb563b88"
---

# CPIC与DPWG用药指南解释

> Soma 云市场技能 · SOMA-SK-0864 · 药物基因组学

1. 确认患者基因型或星等位基因、代谢表型、药物、适应证、年龄和关键合并用药。
2. 锁定指南组织、版本、发布日期和适用人群，检查监管标签与本地规范。
3. 将基因型准确映射到指南表型和推荐分支，保留无法唯一映射的情况。
4. 逐条说明推荐强度、替代药、剂量调整、监测和非遗传影响因素。
5. 输出指南原意摘要、患者匹配、证据等级和临床复核问题。

本Skill解释指南，不替代医师处方；CPIC与DPWG不一致时必须并列呈现而非任选其一。
