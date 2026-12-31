---
name: "药物-靶点结合活性数据检索"
displayName: "药物-靶点结合活性数据检索"
description: "当用户需要检索化合物与靶点之间的Ki、Kd、IC50、EC50等活性数值，并核对实验体系、单位和文献时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0658"
    group: "AI 药物发现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-drug-discovery/0.3.0/package.tar.gz"
      commit: "4456c08c75f79a6e7c5962b2f07faef9e9c8aa97af64ac1cf9c937476e9f8c30"
      kind: soma-import
    references: []
  source:
    package: "22 AI药物发现"
    sourceId: "22-ai-ai-drug-discovery-dti-prediction"
---

# 药物-靶点结合活性数据检索

> Soma 云市场技能 · SOMA-SK-0658 · AI 药物发现

## 检索口径

先固定化合物结构或盐型、靶点名称与物种、蛋白构建体、所需端点和实验类型。结合亲和力、酶抑制、细胞效力与功能效能属于不同问题，不能只按数值大小混排。

## 整理流程

1. 统一化合物与靶点标识后检索BindingDB、ChEMBL或其他原始可追溯数据源，并保存记录ID、论文和查询日期。
2. 每条记录保留端点类型、关系符号、数值、单位、pChEMBL换算条件、实验体系、物种、构建体和底物或配体条件。
3. 将Ki、Kd、IC50和EC50分层汇总；只有在模型假设与实验条件充分时才做换算，不默认IC50等于结合常数。
4. 规范化单位但保留原始值；对“>”“<”等删失数据使用区间语义，不擅自替换为边界数值。
5. 依据结构、实验和文献识别重复记录，冲突值按测定体系拆分并报告，而不是取无条件平均。

## 结果表

输出标准化活性记录、实验上下文、来源与可比性分组、重复/冲突说明和检索覆盖。数据库聚合的多条记录可能来自同一实验，不能当作独立重复。
