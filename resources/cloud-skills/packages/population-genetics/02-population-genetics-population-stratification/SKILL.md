---
name: "群体结构与祖源分析"
displayName: "群体结构与祖源分析"
description: "当用户的遗传样本混在人群/批次中、PCA出现离群、担心病例对照来源不同或需要祖源和亲缘校正时使用，包括PCA/ADMIXTURE；不用于判定个人民族或文化身份。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0222"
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
    sourceId: "02-population-genetics-population-stratification"
---

# 群体结构与祖源分析

> Soma 云市场技能 · SOMA-SK-0222 · 群体遗传学

输入基因型先完成样本/位点缺失、MAF 和基础质量控制。去除近亲或明确采用能处理亲缘的方案，并在 PCA 前做 LD 剪枝及长程 LD 区域处理。

PCA 用于描述连续遗传结构；ADMIXTURE 或监督祖源估计用于给定参考下的成分模型。比较多个 K 时结合交叉验证、重复运行和已知参考群体，不把一个颜色块直接命名为族群身份。

检查 PC 是否与芯片、测序中心、批次或缺失率相关；参考群体的覆盖和样本量决定祖源比例能解释到什么程度。混合祖源个体不应被强制塞进单一标签。

交付 PC 坐标与载荷、祖源成分、离群/近亲处理、参考群体和参数稳定性。结果用于群体层校正与描述，不用于推断个人文化、民族或身份。

## 识别、执行与自动交付

“为什么两组样本分成两团”先检查技术批次、祖源、近亲与缺失，用户不需给出PC数量。读[祖源结构操作](references/祖源结构操作.md)。真实坐标产生后直接生成PC对、批次着色、方差解释和成分图；展示参考覆盖限制，不能凭离群图自动排除样本。
