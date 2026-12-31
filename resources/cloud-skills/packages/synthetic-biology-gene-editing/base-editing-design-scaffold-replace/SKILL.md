---
name: "CRISPR碱基编辑设计与结果评估"
displayName: "CRISPR碱基编辑设计与结果评估"
description: "当用户需要设计CBE或ABE碱基编辑并比较目标产物、旁观者编辑和脱靶风险时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0684"
    group: "合成生物学与基因编辑"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-synthetic-biology/0.3.0/package.tar.gz"
      commit: "3d552376b34f2999c685788f11e8fea68b7cd02e70ca6ca90d3ed7ceca3a963b"
      kind: soma-import
    references: []
  source:
    package: "26 合成生物学"
    sourceId: "base-editing-design-scaffold-replace"
---

# CRISPR碱基编辑设计与结果评估

> Soma 云市场技能 · SOMA-SK-0684 · 合成生物学与基因编辑

## 先判断是否可行

将期望变异写成参考链上的碱基变化，确认 CBE/ABE 能否实现、编辑哪一条链，以及目标碱基能否落入可用编辑器的活性窗口。无法由转换型编辑实现时，不应硬选导向RNA。

## 设计资料

需要参考序列和版本、目标变异、细胞类型、可用编辑器与Cas/PAM、允许的旁观者编辑、交付方式和目标纯度。

## 以产物谱排序

- 枚举可用 PAM，标记目标碱基和窗口内所有可编辑碱基。
- 结合编辑器、局部序列和细胞背景预测目标产物及各旁观者组合。
- 检查剪接、密码子、调控元件和潜在无义变化，不能只比较总编辑率。
- 加入DNA脱靶、Cas非依赖编辑及适用时的RNA脱靶证据。
- 优先选择目标基因型纯度高且功能副作用可控的候选，并保留备选编辑器。

## 验证要求

交付候选导向RNA、编辑器、PAM、窗口、预期产物谱和风险。测序应能区分所有主要等位基因，并包含未编辑、阳性和功能对照；预测窗口不是固定硬边界。
