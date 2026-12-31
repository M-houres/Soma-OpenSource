---
name: "分子特征驱动的临床试验匹配"
displayName: "分子特征驱动的临床试验匹配"
description: "当用户需要依据疾病、分子变异、生物标志物和临床状态检索并排序适合的临床试验时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0943"
    group: "精准医学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-precision-medicine/0.3.0/package.tar.gz"
      commit: "9e75ce3ddd49c0af7dbcbf33863690f2abd6f200c4f6673ddfc7957a40393fcf"
      kind: soma-import
    references: []
  source:
    package: "18 精准医学"
    sourceId: "clinical-molecular-trial-matching"
    legacyId: "codar-precision-medicine-skill-c3b2ae1b951e"
---

# 分子特征驱动的临床试验匹配

> Soma 云市场技能 · SOMA-SK-0943 · 精准医学

将患者信息拆成可核对字段：诊断与分期、分子标志物及检测方法、既往治疗、年龄/体能状态、器官功能、地区和时间要求。未提供的信息标为未知，不默认满足。

检索时保存注册平台、日期和状态。逐项解析入排标准，区分必须满足、明确排除、需人工确认和仅用于排序的偏好。分子变异要核对基因组版本、变异类型、阳性阈值及试验接受的是特定位点、基因层改变还是通路标志物。

交付候选试验、当前招募地点、逐条件匹配表、缺失信息和排序理由。试验注册状态可能变化，联系前应重新核对；匹配结果只用于筛选，不能代替研究团队的资格审查或临床建议。
