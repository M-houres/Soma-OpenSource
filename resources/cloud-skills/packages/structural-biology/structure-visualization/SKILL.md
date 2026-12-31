---
name: "蛋白质结构可视化"
displayName: "蛋白质结构可视化"
description: "用于制作蛋白结构、复合物、口袋、突变位点和轨迹的可解释图像或会话；当用户需要PyMOL/ChimeraX展示时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0609"
    group: "结构生物学"
    phase: "report"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-visualization"
    legacyId: "codar-structural-biology-skill-a3e4c4972704"
---

# 蛋白质结构可视化

> Soma 云市场技能 · SOMA-SK-0609 · 结构生物学

1. 明确图要表达的结构关系，并锁定链、残基编号和构象。
2. 主体、配体、关键残基和不确定区域使用一致且色盲友好的编码，避免颜色含义冲突。
3. 界面或口袋图同时给出整体定位和局部近景，必要时显示表面、距离或密度。
4. 保留脚本或会话、相机方向、选择语句和渲染参数，确保可重复生成。
5. 输出矢量或高分辨率图、图注和结构来源。

不得通过裁剪、视角或隐藏冲突原子夸大结构证据；预测低置信区域应清楚标示。
