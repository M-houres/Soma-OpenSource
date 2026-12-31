---
name: "DNA组装与分子克隆"
displayName: "DNA组装与分子克隆"
description: "当用户需要在Gibson、Golden Gate等组装方式之间选择并设计片段连接和构建验证时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0697"
    group: "合成生物学与基因编辑"
    phase: "acquire"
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
    sourceId: "26-synthetic-biology-gene-design"
---

# DNA组装与分子克隆

> Soma 云市场技能 · SOMA-SK-0697 · 合成生物学与基因编辑

## 方法选择

- 少量片段、一次性无缝构建通常先评估 Gibson。
- 模块化组合、方向性多片段或文库构建通常先评估 Golden Gate。
- 已有兼容限制位点的简单插入可考虑传统酶切连接。

开始前需要载体和全部插入片段的完整 5'→3' 序列、预期拓扑、片段方向、连接点、阅读框和可用载体/酶。

## 连接设计

1. 按最终产物顺序拼出理论序列，包括环状起点连接。
2. 检查重复、极端 GC、阅读框、启动子方向及 Golden Gate 内部 Type IIS 位点。
3. Gibson 重叠需唯一且退火性质相容；Golden Gate 四碱基粘性末端需定向、互不重复且避免自配对。
4. 将连接序列转成扩增引物或合成片段，并再次核对接头方向和总长度。
5. 设计菌落PCR、诊断酶切和跨全部连接点的测序；关键构建优先完整质粒测序。

## 交付

给出方法理由、片段顺序、每个连接点、扩增/合成序列、理论产物和验证读出。计算上可拼接不代表克隆一定正确，不能省略结构验证。
