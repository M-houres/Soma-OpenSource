---
name: "变异功能注释"
displayName: "变异功能注释"
description: "当用户需要把 VCF 变异映射到基因、转录本、蛋白后果和群体数据库时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0204"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "variant-annotation-gene-consequence"
---

# 变异功能注释

> Soma 云市场技能 · SOMA-SK-0204 · 基因组学

输入 VCF 应先完成参考核对、规范化和多等位处理。选择 VEP、SnpEff 或 ANNOVAR 时，固定基因组构建、基因注释发布版和外部数据库版本。

## 转录本规则

说明采用 MANE Select、canonical、所有转录本还是项目指定转录本。一个变异可同时是不同转录本的错义、内含子或剪接变异，不能只保留最严重后果而丢失上下文。

附加群体频率、临床记录或预测分数时，按标准化等位基因匹配并记录未命中。抽查复杂 Indel、多等位位点、剪接边界和基因重叠区域。

交付注释 VCF/表、字段字典、数据库版本、转录本选择规则、未注释与多重映射记录。功能后果是注释，不等于致病性结论。
