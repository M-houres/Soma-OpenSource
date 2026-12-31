---
name: "TWAS转录组关联分析"
displayName: "TWAS转录组关联分析"
description: "当用户有疾病GWAS想找相关组织/表达基因、问遗传预测表达与疾病是否有关，或需要TWAS、FUSION、PrediXcan、MetaXcan及显著邻近基因解释时使用；普通差异表达问题不直接做TWAS。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0267"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "genomics-transcriptome-wide-association"
    legacyId: "codar-population-genetics-skill-3c97877219ca"
---

# TWAS转录组关联分析

> Soma 云市场技能 · SOMA-SK-0267 · 群体遗传学

选择与性状相关的组织、与 GWAS 祖源匹配的表达权重和 LD 参考。协调基因组构建、效应等位基因和回文 SNP，记录每个基因实际进入模型的变异。

TWAS 检验的是遗传预测表达与性状的关联。邻近基因的预测表达可能因共享 LD 同时显著，因此显著基因还需条件分析、精细定位或共定位。

多组织分析应对基因与组织数量做相应校正，并报告权重模型的预测性能。交付基因—组织效应、权重版本、有效 SNP、校准结果和后续共定位证据；不能把 TWAS 显著直接写成基因表达导致疾病。

## 识别、执行与自动交付

仅有基因与发表目标先核实是否有GWAS和合适权重；用户不需知道预测模型。读[TWAS操作](references/TWAS操作.md)，区分个体基因型评分与汇总统计分支，先检查组织、权重和可用SNP。完成后直接输出基因-组织效应图及权重覆盖图，连同条件/共定位支持；显著表达关联不是表达改变的干预效应。
