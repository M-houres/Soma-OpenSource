---
name: "亲和蛋白质组分析"
displayName: "亲和蛋白质组分析"
description: "当用户需要分析 Olink、SomaScan 等亲和试剂平台的 NPX/RFU 数据，正确处理板效应、检测限、探针版本和一蛋白多探针时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0555"
    group: "蛋白质组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-proteomics/0.3.0/package.tar.gz"
      commit: "13acc5e363444fccce5b99bf7b95eef65fdff48ff35a9142b31e535c2f02f157"
      kind: soma-import
    references: []
  source:
    package: "07 蛋白质组学"
    sourceId: "proteomics-affinity-profiling"
    legacyId: "codar-proteomics-skill-7ae7402e3a27"
---

# 亲和蛋白质组分析

> Soma 云市场技能 · SOMA-SK-0555 · 蛋白质组学

## 平台信息决定处理方式

确认平台、panel/试剂版本、输出尺度、板布局、桥接样本、平台 QC 标记和 LOD 规则。NPX 与 RFU 不是可直接互换的浓度，不能套用质谱搜索或蛋白推断流程。

## 数据整理

1. 校验样本—板—孔映射，排查重复、换板和失败样本。
2. 按厂商定义解释 QC 和标准化结果；如需追加板校正，先确认条件与板不完全混杂。
3. 保留探针 ID 作为分析单位，再映射到蛋白；多个探针对同一蛋白的结果分别报告。
4. 在样本层建立差异或关联模型，纳入必要的批次和临床协变量。
5. 对低于 LOD 的值按平台尺度和问题处理，避免一律填成零或最小值。

## 质量判断

检查桥接样本、板内/板间漂移、低于 LOD 比例、溶血或采样质量、重复一致性和探针注释更新。显著结果若只来自单个探针，应标记特异性风险。

## 交付

提供清洁探针矩阵、样本 QC、板校正说明、差异效应与 FDR、蛋白映射冲突和检测范围边界。
