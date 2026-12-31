---
name: "虚拟敲除与扰动预测"
displayName: "虚拟敲除与扰动预测"
description: "当用户需要使用已训练单细胞模型预测基因敲除、过表达或其他扰动后的表达状态，并评估训练域和校准限制时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0468"
    group: "单细胞与虚拟细胞"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "05-single-cell-virtual-cell-b09-t04"
---

# 虚拟敲除与扰动预测

> Soma 云市场技能 · SOMA-SK-0468 · 单细胞与虚拟细胞

## 输入和适用域

需要基线单细胞数据、模型及训练版本、目标基因/扰动方式、细胞类型、剂量或时间、对照和可用验证集。先确认模型见过相近物种、组织、细胞状态和扰动类型。

## 预测与验证

1. 建立匹配对照，检查目标基因在起始细胞中是否表达以及扰动在生物学上是否可执行。
2. 记录输入归一化、模型参数和扰动编码；输出后验或多个采样结果，不只给一个平均向量。
3. 量化目标样本到训练域的距离，未见细胞、未见基因组合或远剂量单独标记。
4. 用 held-out Perturb-seq、已知靶基因和通路方向评估校准；防止验证细胞或同一扰动泄漏进训练。
5. 比较不同种子、模型和简单基线，按一致性与实验可行性排序候选。

## 交付和限制

交付预测效应、细胞群差异、不确定性、适用域、失败外推、通路和实验优先级。虚拟敲除生成的是模型假设，不能作为真实基因扰动或因果结论。
