---
name: "单颗粒跟踪与扩散分析"
displayName: "单颗粒跟踪与扩散分析"
description: "当用户需要从视频显微图像定位颗粒、连接轨迹并计算MSD或扩散系数时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0998"
    group: "计算病理"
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
    sourceId: "imaging-particle-tracking"
    legacyId: "codar-ai-medical-imaging-skill-fee1b9af9ecf"
---

# 单颗粒跟踪与扩散分析

> Soma 云市场技能 · SOMA-SK-0998 · 计算病理

需要像素尺寸、帧间隔、曝光、成像维度和代表性视频。先校正背景、漂移和坏点，再在少量帧上确定颗粒检测阈值与点扩散大小。

轨迹连接的最大位移、memory 和冲突规则应由预期运动与粒子密度决定。高密度、闪烁或离开焦面时，错误连接比漏检更难察觉；用叠加视频人工检查。

计算 MSD 前处理定位误差、运动模糊和轨迹长度。二维/三维和布朗、受限、定向运动使用不同模型；只在有足够 lag 支持的区间拟合扩散系数。

交付检测点、轨迹、漂移校正、MSD/扩散结果、参数和被排除轨迹。组间统计以独立细胞或实验为单位，不把每条轨迹当独立生物重复。
