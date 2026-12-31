---
name: "Nicheformer空间细胞表征"
displayName: "Nicheformer空间细胞表征"
description: "当用户需要用Nicheformer分析空间转录组细胞表征、组织微环境或空间邻域时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0482"
    group: "生物基础模型"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-biological-foundation-models/0.3.0/package.tar.gz"
      commit: "12b5971f51b9cde0be9817cad4f1c14e370e531c65a45432dc3c97c38c97343c"
      kind: soma-import
    references: []
  source:
    package: "21 生物基础模型"
    sourceId: "21-biological-foundation-models-nicheformer"
---

# Nicheformer空间细胞表征

> Soma 云市场技能 · SOMA-SK-0482 · 生物基础模型

准备细胞级或 spot 级表达矩阵、空间坐标、样本/切片编号和组织来源，并确认所选检查点支持该平台与物种。记录基因标识转换和模型词表覆盖率；坐标单位、方向或切片配准不清时，先解决空间含义再建模。

## 构建空间表示

按照检查点训练约定处理计数、基因顺序和输入长度，不能把常规单细胞归一化习惯直接套入。明确邻域是由固定半径、k近邻、组织分区还是模型内部规则定义，并保存邻接关系。细胞类型标签可用于解释或监督任务，但未知标签和低质量细胞不得被强制归入已有类别。

用嵌入完成微环境聚类、邻域比较或下游预测时，以患者或切片为单位划分训练、验证和测试集，避免相邻细胞跨集合泄漏。至少和表达主成分、非空间模型或简单空间邻域汇总比较，并检查结果是否由批次、细胞密度或组织边界驱动。

交付细胞/spot嵌入、邻域定义、聚类或预测结果、词表覆盖率、样本级稳定性和无法可靠表示的对象清单。空间共现只能支持邻近模式，不能单独证明细胞通讯、作用方向或因果机制；跨平台、跨组织应用需独立验证。
