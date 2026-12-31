---
name: "环境RNA污染校正"
displayName: "环境RNA污染校正"
description: "当用户需要估计 droplet scRNA-seq 空液滴中的环境 RNA，并在保留原始计数的前提下校正受污染细胞时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0421"
    group: "单细胞与虚拟细胞"
    phase: "analyze"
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
    sourceId: "05-single-cell-virtual-cell-b02-t02"
---

# 环境RNA污染校正

> Soma 云市场技能 · SOMA-SK-0421 · 单细胞与虚拟细胞

## 必需数据

需要每个样本的 raw 与 filtered 矩阵、空液滴、细胞条形码、初步细胞群和可能的污染 marker。没有 raw 背景时可以评估污染迹象，但不能可靠重建环境表达谱。

## 校正步骤

1. 分样本比较空液滴与细胞表达，识别高丰度释放基因及污染最明显的低 RNA 细胞。
2. 用 SoupX、CellBender 等估计背景和污染比例；选择模型时说明是否依赖聚类或预设 marker。
3. 同时保存原始与校正计数，记录每个细胞和基因被调整的量。
4. 检查细胞类型特异 marker 是否被恢复，以及真实表达的高丰度基因是否被过度扣除。
5. 比较校正前后细胞质量、聚类、组成和关键差异，不因图更整齐就认定校正成功。

## 停止条件与交付

出现大量负面效应、低 RNA 群被清空或已知阳性 marker 消失时，降低校正强度并保留原始结果。交付背景谱、污染估计、校正矩阵、前后对比和不确定细胞。
