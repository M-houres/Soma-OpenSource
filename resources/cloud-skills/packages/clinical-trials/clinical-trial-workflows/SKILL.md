---
name: "临床试验检索与方案设计"
displayName: "临床试验检索与方案设计"
description: "当用户需要检索相关临床试验、评估可行性或起草研究方案框架时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0909"
    group: "临床试验设计"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "clinical-trial-workflows"
---

# 临床试验检索与方案设计

> Soma 云市场技能 · SOMA-SK-0909 · 临床试验设计

检索现有试验和设计新方案是两件事，先确认用户要哪一种；需要两者时，先检索再让证据缺口影响设计。

## 检索试验

把疾病、人群、干预、阶段、地区和状态拆成可复现条件，保存数据库、检索式和日期。按注册号去重，逐条核对招募状态、最后更新时间、主要终点和关键入排标准。注册记录说明计划，不等于已证实疗效。

## 起草方案

先写研究问题和 estimand，再确定对照、随机化、盲法、主要终点、随访窗、分析集和中止规则。样本量必须对应主要终点、目标效应、显著性、功效、失访和设计效应。

输出试验筛选表或方案骨架，并显式标出需要临床、统计、伦理和法规负责人确认的内容。不要自行替换入排标准，也不要根据方便获得的数据改变主要问题。
