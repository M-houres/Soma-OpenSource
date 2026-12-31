---
name: "三维医学影像配准与重采样"
displayName: "三维医学影像配准与重采样"
description: "当用户需要用SimpleITK对CT、MRI或显微体数据进行刚体、仿射或形变配准，并安全重采样影像与标签时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0977"
    group: "医学影像与智能"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "imaging-volume-registration"
    legacyId: "codar-ai-medical-imaging-skill-7fe83ad0dc2c"
---

# 三维医学影像配准与重采样

> Soma 云市场技能 · SOMA-SK-0977 · 医学影像与智能

明确 fixed、moving、目标坐标系和配准目的是同一患者多模态、纵向随访还是群体模板。先检查 origin、spacing、direction 和物理覆盖，不能只比较数组尺寸。

由任务选择刚体、仿射或形变模型，设置适合模态的相似性度量和多分辨率策略。保存变换方向；将 moving 重采样到 fixed 时不要误用逆变换。

连续强度影像可用线性/B 样条插值，标签、mask 和离散概率不得使用会产生新类别的插值。用叠加图、解剖标志点、Jacobian 和目标配准误差检查结果，防止形变折叠。

交付变换、重采样影像、参数、定量/可视化 QC 和失败样本。配准失败时停止下游特征提取，而不是用强形变掩盖不一致。
