---
name: "空间ATAC与空间表观组分析"
displayName: "空间ATAC与空间表观组分析"
description: "当用户需要分析带空间坐标的染色质可及性或空间表观组数据，并识别空间调控区域、细胞状态和区域差异时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0487"
    group: "空间组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-spatial-omics/0.3.2/package.tar.gz"
      commit: "2f77b0ce38ce9b7ecd36109a8b11d487785ffd9d10aa1146855e49028618ea79"
      kind: soma-import
    references: []
  source:
    package: "06 空间组学"
    sourceId: "06-spatial-omics-b05-t01"
---

# 空间ATAC与空间表观组分析

> Soma 云市场技能 · SOMA-SK-0487 · 空间组学

该任务同时依赖空间坐标和稀疏的染色质可及性信号，不能把普通 scATAC-seq 聚类后再简单贴回图片。开始前确认平台、spot 或细胞分辨率、组织图像、坐标系、片段文件、peak 集合、样本批次和切片方向。

先完成每个空间单位的片段数、TSS enrichment、FRiP、核小体周期和重复率检查，再建立可比较的 peak-by-location 矩阵。区域识别需要同时考虑表观相似性与空间邻接；差异可及性分析必须把样本或切片作为生物重复，不能把相邻 spot 当作独立重复。

需要选择邻接图、平滑强度、区域差异和 peak-to-gene 关联时读取[空间建模与质控](references/空间建模与质控.md)。交付空间质控图、空间区域、区域差异 peak、转录因子活性、候选调控元件—基因联系和跨切片复现结果。

空间平滑可能制造边界或掩盖稀有区域。图像共定位和相关关系不能单独证明调控因果，重要结论应与 RNA、蛋白、motif 或扰动证据联合验证。
