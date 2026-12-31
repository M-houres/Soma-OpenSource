---
name: "转录因子活性推断"
displayName: "转录因子活性推断"
description: "用于从表达数据和TF—靶基因regulon推断转录因子活性；当TF自身表达量不足以代表其调控状态时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0367"
    group: "转录组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-transcriptomics/0.3.2/package.tar.gz"
      commit: "5b55cdee32fec2c3c4595a7e980f8e1158736e91acf8993a7aa24f4661557975"
      kind: soma-import
    references: []
  source:
    package: "04 转录组学"
    sourceId: "04-transcriptomics-tf-activity-inference"
---

# 转录因子活性推断

> Soma 云市场技能 · SOMA-SK-0367 · 转录组学

## 开始前

准备适当归一化的基因表达矩阵、样本设计、物种与基因ID，以及DoRothEA、CollecTRI或自定义regulon。记录每条TF—靶基因边的方向、权重和置信等级。

## 执行流程

1. 统一表达矩阵与regulon的基因标识，报告匹配率；覆盖过低或靶基因过少的TF不做强解释。
2. 用decoupleR、VIPER或等价方法按边的方向与权重计算样本级活性，不能仅用TF自身mRNA表达替代。
3. 根据组织、物种和实验条件筛选regulon，分别运行高置信集合与扩展集合，评估资源选择敏感性。
4. 检查分数的null或置换分布、样本批次、极端靶基因及不同算法一致性；组间比较在原始样本或受试者层面建模。
5. 对关键TF列出实际驱动分数的靶基因，并与ChIP、motif、磷酸化或扰动证据交叉验证。

## 交付与解释

交付TF活性矩阵、差异活性、regulon版本、支持靶基因、稳定性和冲突结果。活性分数依赖先验网络和表达覆盖，不等同于直接测得的蛋白活性或DNA结合。
