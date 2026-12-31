---
name: "观察性组学因果驱动分析"
displayName: "观察性组学因果驱动分析"
description: "当用户需要从观察性转录组或多组学数据寻找候选因果驱动因子，并区分预测、干预效应与相关性时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0251"
    group: "群体遗传学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "mendelian-randomization"
---

# 观察性组学因果驱动分析

> Soma 云市场技能 · SOMA-SK-0251 · 群体遗传学

该能力用于 CauFinder 一类“从观察性组学推断候选驱动因子”的任务，不代替孟德尔随机化，也不把机器学习重要性当作因果效应。先定义处理或状态、结局、时间顺序、混杂因素、批次和可用的先验网络。

建立与研究问题匹配的因果图，明确哪些变量可调整、哪些可能是中介或碰撞点。模型训练必须把样本、供者或队列正确分组切分；驱动分数需要与普通预测重要性、差异表达和网络中心性比较。使用重采样、负对照、替代调整集和外部队列检查稳定性。

设计变量角色、稳健性分析和输出时读取[因果识别与验证](references/因果识别与验证.md)。交付假设因果图、识别条件、候选驱动排序、效应方向、稳定性、替代解释和实验验证建议。

没有干预、时间、遗传工具或充分混杂控制时，只能称为“候选因果驱动”或“与假设一致的驱动信号”，不能声称已经证明因果关系。
