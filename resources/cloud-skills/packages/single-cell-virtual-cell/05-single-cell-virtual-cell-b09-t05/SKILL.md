---
name: "单细胞药物响应模拟"
displayName: "单细胞药物响应模拟"
description: "当用户需要利用单细胞基线和扰动图谱预测药物在不同细胞状态中的响应，并明确剂量、时间和训练域外推风险时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0463"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "05-single-cell-virtual-cell-b09-t05"
---

# 单细胞药物响应模拟

> Soma 云市场技能 · SOMA-SK-0463 · 单细胞与虚拟细胞

## 问题与模型域

明确药物及结构/稳定标识、剂量、暴露时间、目标细胞类型、预期终点和可用对照。需要模型训练数据的化合物、细胞、剂量和时间覆盖，不能只提供模型名称。

## 预测流程

1. 将目标细胞状态与训练域比较，量化细胞、药物和条件的外推距离。
2. 匹配未处理/溶剂对照，区分表达变化、细胞死亡和细胞组成改变。
3. 输出每个细胞群的预测分布或不确定性，而不是只给平均差异基因。
4. 用已知靶点、通路方向、剂量关系和留出扰动验证；新药或新细胞群单独标记外推。
5. 比较简单签名匹配基线与复杂模型，确认增益不是批次或训练泄漏。

## 排序与交付

按效应、置信度、外推风险和可实验性排序药物—细胞群组合，给出候选 biomarker 和验证设计。模拟结果不等于药效、毒性或临床反应，不能替代真实剂量实验。
