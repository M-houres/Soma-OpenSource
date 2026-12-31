---
name: "他克莫司基因型指导剂量"
displayName: "他克莫司基因型指导剂量"
description: "用于结合CYP3A5等基因型和移植临床因素解释他克莫司起始剂量；当用户明确询问他克莫司PGx剂量时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0857"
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
    sourceId: "17-pharmacogenomics-tacrolimus-dosing"
---

# 他克莫司基因型指导剂量

> Soma 云市场技能 · SOMA-SK-0857 · 药物基因组学

1. 核对CYP3A5基因型、移植器官、年龄、祖源、给药途径、合并药和目标谷浓度。
2. 将基因型映射为表达者或非表达者表型，确认罕见等位基因与检测覆盖。
3. 按最新指南解释起始剂量调整倍数、上限和适用条件，不忽略药物相互作用。
4. 强调治疗药物监测，根据谷浓度、肾功能和临床状态快速个体化调整。
5. 输出指南匹配、起始讨论范围、监测计划和技术/临床限制。

基因型主要帮助起始剂量，不能替代血药浓度监测；最终处方由移植团队决定。
