---
name: "蛋白质组公共数据检索"
displayName: "蛋白质组公共数据检索"
description: "当用户需要在 PRIDE/ProteomeXchange 中定位适合复用的蛋白质组项目，并核实样本、原始文件、许可和再分析可行性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0553"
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
    sourceId: "proteomics-public-data"
    legacyId: "codar-proteomics-skill-da00a1a58fbf"
---

# 蛋白质组公共数据检索

> Soma 云市场技能 · SOMA-SK-0553 · 蛋白质组学

## 把需求写成筛选条件

至少确定物种、组织或疾病、样本类型、采集方式、仪器、定量策略、修饰和预期对照。只给疾病名称时，先问用户要原始谱图、处理矩阵还是已发表结果。

## 检索与核对

1. 用同义词和受控字段检索 PXD 项目，记录查询日期及数据库版本。
2. 从项目页核对论文、物种、实验设计和文件类型；不要用标题摘要替代样本级信息。
3. 建立样本—raw—结果文件映射，优先选择带 SDRF、搜索参数和 FASTA 的项目。
4. 检查许可、受控访问、文件大小、厂商格式以及当前环境能否转换和重新搜索。
5. 对重复上传、衍生项目或同一队列的多个 PXD 去重。

## 可复用性判定

说明是否存在足够独立样本、合适对照、明确批次和原始数据。缺少样本映射、搜索空间或通道表时，标记为“可下载但不可直接合并”。

## 交付

给出 PXD、项目链接或稳定标识、纳入/排除理由、样本与文件清单、许可、预计下载量和再分析缺口，不承诺尚未验证的文件可用性。
