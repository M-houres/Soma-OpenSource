---
name: "预后生物标志物生存分析"
displayName: "预后生物标志物生存分析"
description: "当用户需要用生物标志物预测生存、复发或其他时间结局，并评估其独立预后价值时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0948"
    group: "精准医学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-precision-medicine/0.3.0/package.tar.gz"
      commit: "9e75ce3ddd49c0af7dbcbf33863690f2abd6f200c4f6673ddfc7957a40393fcf"
      kind: soma-import
    references: []
  source:
    package: "18 精准医学"
    sourceId: "clinical-prognostic-survival"
    legacyId: "codar-precision-medicine-skill-65e7adb188af"
---

# 预后生物标志物生存分析

> Soma 云市场技能 · SOMA-SK-0948 · 精准医学

确定时间零点、终点、删失、竞争事件和标志物测量时间。随访后才获得的标志物不能当基线预测量；动态标志物需要时间依赖模型或 landmark 设计。

连续标志物优先保留连续形式，检查非线性；根据数据寻找切点会夸大效应，若必须分类需独立验证。Cox 模型检查比例风险、事件数与参数量，并与已有临床模型比较，而不是只报告单因素显著。

交付风险比及区间、调整变量、校准、时间依赖区分度或 Brier 分数、风险分层图和增量价值。明确预后关联不等同治疗预测，也不能据此推断标志物的致病机制。
