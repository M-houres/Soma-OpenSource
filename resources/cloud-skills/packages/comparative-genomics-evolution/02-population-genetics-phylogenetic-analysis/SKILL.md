---
name: "系统发育树构建与评估"
displayName: "系统发育树构建与评估"
description: "当用户需要从序列或基因组构建系统发育树、选择模型并评估分支支持时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0287"
    group: "比较基因组与进化"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "02-population-genetics-phylogenetic-analysis"
---

# 系统发育树构建与评估

> Soma 云市场技能 · SOMA-SK-0287 · 比较基因组与进化

用户要求根树操作、分化时间或物种树时，先读取[树操作、物种树与分化时间](references/树操作、物种树与分化时间.md)，不得把普通枝长当作时间。

先确认序列确为同源，并区分基因树、核心基因组树和物种树问题。多序列比对后检查错配、大片缺失、饱和和重组；修剪规则应保留。

依据数据选择替换模型、分区和最大似然或贝叶斯方法。外群要足够近以可靠比对，又能提供根；根的位置不能靠绘图软件随意指定。

bootstrap 或后验概率衡量给定模型下的分支支持，不代表该分支无条件正确。比较不同比对、模型、重组处理和基因集合的拓扑稳定性。

交付原始/修剪比对、树文件、模型、外群、支持度和冲突分支。不要把枝长直接解释成时间，除非另有时钟模型和校准。
