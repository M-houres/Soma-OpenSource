---
name: "H&E虚拟空间转录组预测"
displayName: "H&E虚拟空间转录组预测"
description: "当用户需要用DeepSpot-M从H&E切片切块预测空间基因表达并评估适用性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1008"
    group: "计算病理"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "pathology-virtual-spatial-omics"
    legacyId: "codar-ai-medical-imaging-skill-42aa0f50c59e"
---

# H&E虚拟空间转录组预测

> Soma 云市场技能 · SOMA-SK-1008 · 计算病理

需要同一组织切片或严格配准的 H&E 与空间表达数据、spot 坐标、基因集合和患者/切片分组。先确认模型版本、训练组织和目标组织是否匹配。

按真实 spot 尺度从 H&E 提取 patch，保持颜色与坐标映射。训练、调参和测试按患者或切片分离，不能让相邻 patch 跨集合。颜色归一化仅在训练数据拟合，并评估扫描仪与染色批次。

对每个基因报告预测相关、误差和空间结构保持度，同时与均值/邻域等简单基线比较。重点查看坏死、空白、折叠和训练域外组织。

交付预测表达矩阵、空间图、基因级性能、外部切片验证和不适用区域。预测的是模型估计的表达，不是实际测序结果，也不能声称达到单细胞分辨率。
