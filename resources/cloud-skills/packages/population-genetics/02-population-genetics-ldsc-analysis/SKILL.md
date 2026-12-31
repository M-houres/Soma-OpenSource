---
name: "遗传力、遗传相关与Genomic SEM分析"
displayName: "遗传力、遗传相关与Genomic SEM分析"
description: "当用户问某病受遗传影响多大、两种疾病是否共享遗传背景、多个性状能否构成共同因素，或遇到GWAS整体膨胀、需要LDSC/Genomic SEM时使用；不要求知道遗传协方差术语。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0243"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "02-population-genetics-ldsc-analysis"
---

# 遗传力、遗传相关与Genomic SEM分析

> Soma 云市场技能 · SOMA-SK-0243 · 群体遗传学

先把 GWAS 汇总统计统一到同一构建和效应方向，提供有效样本量、祖源、病例比例及样本重叠。LD score 参考必须与祖源匹配。

LDSC 先估计 SNP 遗传力、截距和性状间遗传协方差。遗传相关只表示共享遗传影响，不能说明因果方向。进入 Genomic SEM 前检查协方差矩阵是否稳定，模型参数是否可识别，并说明理论结构。

报告遗传力、截距、遗传/采样协方差、SEM 路径、标准误和拟合指标。重点检查负方差、相关大于一、近奇异矩阵和对性状删除的敏感性。模型拟合良好不代表所选生物学解释唯一。

## 识别、执行与自动交付

“这几个病是不是同一遗传基础”先识别是总体共享还是特定位点问题；后者应做区域分析而非用全基因组相关替代。读[遗传结构操作](references/遗传结构操作.md)，按数据质量先遗传力、后相关、再有理论依据的SEM。实际产物直接画遗传力森林、相关热图及模型路径，图中注明尺度、区间和拟合。数据不足先说明不可识别，不能从相关反推方向。
