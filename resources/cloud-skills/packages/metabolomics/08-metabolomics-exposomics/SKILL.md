---
name: "暴露组学分析"
displayName: "暴露组学分析"
description: "当用户需要整合环境化学物、外源代谢物和多来源暴露测量，完成证据分级、单暴露扫描和混合暴露分析时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0586"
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
    sourceId: "08-metabolomics-exposomics"
---

# 暴露组学分析

> Soma 云市场技能 · SOMA-SK-0586 · 代谢组学

## 明确时间与来源

记录基质、采样时点、暴露窗口、环境或问卷测量、药物和饮食、结局时间、批次及协变量。先区分外源化学物、内源反应产物、实验室污染和无法判定的候选。

## 分析策略

1. 用空白、标准品、MS/MS 和稳定 ID 建立暴露物证据等级。
2. 对时变暴露评估重复测量可靠性；单个时点不能代表长期暴露时要明确。
3. exposome-wide scan 在受试者层建模并控制混杂、多重检验和检测频率。
4. WQS、BKMR 等混合模型需预设研究问题、方向假设与验证方案；不要从同一数据反复选择模型。
5. 使用负对照、分层和滞后分析评估药物、饮食、疾病状态及反向因果。

## 质控

检查批次、空白污染、相关暴露、低检出、采样时间和结局先后关系。外源候选若没有结构证据，不得仅凭数据库名称作暴露归因。

## 交付

输出暴露特征、注释证据、效应或混合模型、敏感性、时间窗口限制和验证优先级。
