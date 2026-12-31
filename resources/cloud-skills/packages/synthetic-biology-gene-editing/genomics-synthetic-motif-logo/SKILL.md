---
name: "合成构建基序扫描与Logo绘制"
displayName: "合成构建基序扫描与Logo绘制"
description: "当用户需要检查合成启动子、UTR、载体或其他设计构建中的固定、IUPAC或PWM/PSSM基序，并输出位点坐标或序列Logo时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0688"
    group: "合成生物学与基因编辑"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-synthetic-biology/0.3.0/package.tar.gz"
      commit: "3d552376b34f2999c685788f11e8fea68b7cd02e70ca6ca90d3ed7ceca3a963b"
      kind: soma-import
    references: []
  source:
    package: "26 合成生物学"
    sourceId: "genomics-synthetic-motif-logo"
    legacyId: "codar-synthetic-biology-skill-b445f574ee7e"
---

# 合成构建基序扫描与Logo绘制

> Soma 云市场技能 · SOMA-SK-0688 · 合成生物学与基因编辑

## 选对匹配模型

需要待构建序列及方向、构建内坐标、基序形式、是否双链、是否允许重叠、背景频率和阈值依据。固定字符串、简并 IUPAC 与概率矩阵回答的问题不同；全基因组转录因子富集或足迹分析应转到表观基因组学，不在这里代替。

## 扫描规则

- 精确/IUPAC 搜索应保留重叠命中；不能使用会跳过已匹配字符的简单计数。
- 双链 DNA 同时扫描正链和反向互补链，坐标统一回原始序列并标注链。
- PWM/PSSM 先确定背景与伪计数，再从参考阳性、模拟背景或目标假阳性率设阈值。
- 从对齐序列生成 Logo 前检查方向、长度和重复序列，避免少量高度相似序列支配图形。
- 对已知矩阵记录 JASPAR/MEME 等来源、ID和版本。

## 交付边界

输出构建内开始/结束坐标、链、匹配序列、矩阵分数、阈值、背景和Logo，并标出可能影响克隆、表达或稳定性的位点。PSSM分数不是结合概率；序列命中只能提名候选调控位点，不能代替结合或功能实验。
