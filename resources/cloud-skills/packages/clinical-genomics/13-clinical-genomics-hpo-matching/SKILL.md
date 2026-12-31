---
name: "HPO表型与疾病匹配"
displayName: "HPO表型与疾病匹配"
description: "用于把自由文本临床表现标准化为HPO并进行疾病或基因相似度排序；当罕见病分析需要表型驱动优先级时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0938"
    group: "临床基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-clinical-genomics/0.3.2/package.tar.gz"
      commit: "9e4056de6beb32a2128edd3b41204b44b282993ae337fbde64276b5136c5fc90"
      kind: soma-import
    references: []
  source:
    package: "13 临床基因组学"
    sourceId: "13-clinical-genomics-hpo-matching"
---

# HPO表型与疾病匹配

> Soma 云市场技能 · SOMA-SK-0938 · 临床基因组学

1. 从病历中提取阳性、明确阴性、起病年龄、严重程度和检查时间，保留原始表述。
2. 选择最具体的HPO术语，不能确定时标注候选或上位术语，不凭空补充表型。
3. 区分“未检查”与“检查阴性”，纳入年龄依赖和疾病自然史。
4. 使用信息量加权相似度排序疾病与基因，并检查是否被一个非特异术语主导。
5. 输出HPO清单、映射依据、候选疾病/基因和建议补充表型。

表型匹配是排序工具，不是诊断；数据库覆盖偏倚和不完全外显必须写入解释。
