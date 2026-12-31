---
name: "代谢标志物发现"
displayName: "代谢标志物发现"
description: "当用户需要从代谢组数据发现并验证诊断、预后或暴露标志物，重点防止预处理泄漏和只在单一队列有效的过拟合时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0587"
    group: "代谢组学"
    phase: "qc"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-metabolomics/0.3.0/package.tar.gz"
      commit: "3404755c5854aaacf3a0626b67aba5d14c5f8ef6e7c89af1e155eba09e168df4"
      kind: soma-import
    references: []
  source:
    package: "08 代谢组学"
    sourceId: "08-metabolomics-exposure-biomarker-discovery"
---

# 代谢标志物发现

> Soma 云市场技能 · SOMA-SK-0587 · 代谢组学

## 定义用途和数据划分

先明确标志物的目标用途、结局、预测时间点、目标人群和临床基线。需要带批次的质控矩阵、候选注释、协变量，以及按受试者划分的训练、验证和测试队列。

## 建模原则

- 在查看测试集前固定主要指标和数据划分；同一人的重复样本不能跨集合。
- 过滤、归一化、缺失处理、特征选择和调参全部放在训练折内部。
- 先评估单标志物和临床基线，再判断多变量组合是否提供增量价值。
- 嵌套交叉验证用于模型选择；最终性能来自未参与选择的时间、中心或外部队列。
- 同时报告区分度、校准、决策阈值、效应区间和不同亚组稳定性。

## 真实性检查

排查批次与结局混杂、类别不平衡、样本泄漏和注释错误。关键候选要回到峰形、空白、MS/MS 与标准品证据，并评估前处理和储存条件。

## 交付

提供候选列表、模型和完整特征流程、训练/验证性能、校准、外部验证、注释等级及适用人群。探索性模型不能写成临床可用诊断。
