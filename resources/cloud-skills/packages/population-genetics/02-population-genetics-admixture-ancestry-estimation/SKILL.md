---
name: "基因渗入与群体混合检测"
displayName: "基因渗入与群体混合检测"
description: "当用户需要检测群体间基因流、渗入或历史混合，并区分不完全谱系排序时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0216"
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
    sourceId: "02-population-genetics-admixture-ancestry-estimation"
---

# 基因渗入与群体混合检测

> Soma 云市场技能 · SOMA-SK-0216 · 群体遗传学

先画出候选群体拓扑和外群，写清每个 P1、P2、P3、O 的含义。D/f 统计的符号依赖这个顺序，不能在结果出来后交换群体以获得想要方向。

按问题使用 D、f4-ratio、local ancestry、TreeMix 或人口史模型。连锁使位点不独立，区间应采用染色体区块 jackknife 或合适模拟。局部渗入区域还需排除低可比性、参考偏倚和异常突变率。

用替代拓扑、不同样本和人口史模拟检查不完全谱系排序与基因流的可区分性。交付统计量、区间、群体顺序、候选区域和替代解释；结果描述为群体历史证据，不投射到个体身份。
