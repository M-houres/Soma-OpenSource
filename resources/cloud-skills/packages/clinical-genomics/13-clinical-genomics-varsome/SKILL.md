---
name: "临床变异证据检索"
displayName: "临床变异证据检索"
description: "用于检索ClinVar、VarSome及其链接的原始证据并处理分类冲突；当用户需要某一变异的临床记录、提交者和更新时间时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0931"
    group: "临床基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-clinical-genomics/0.3.2/package.tar.gz"
      commit: "9e4056de6beb32a2128edd3b41204b44b282993ae337fbde64276b5136c5fc90"
      kind: soma-import
    references: []
  source:
    package: "13 临床基因组学"
    sourceId: "13-clinical-genomics-varsome"
---

# 临床变异证据检索

> Soma 云市场技能 · SOMA-SK-0931 · 临床基因组学

1. 用HGVS、基因组坐标和参考版本交叉确认同一变异，注意左对齐和转录本差异。
2. 记录ClinVar变异标识、疾病、分类、审查星级、提交者、依据和最后评估日期。
3. VarSome用于聚合和导航，关键判断回到原始数据库、指南、论文或提交证据。
4. 冲突分类按疾病、遗传方式、时间和证据质量拆解，不简单多数表决。
5. 输出证据时间线、冲突来源、可复查链接和当前可支持的结论范围。

数据库条目会更新且可能错误；不能把聚合网站的自动分类直接写入临床报告。
