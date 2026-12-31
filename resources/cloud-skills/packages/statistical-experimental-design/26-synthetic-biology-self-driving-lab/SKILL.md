---
name: "实验室自动化与液体工作站"
displayName: "实验室自动化与液体工作站"
description: "当用户需要把液体处理实验转成可审查的板位、移液和设备操作方案并在执行前模拟时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0103"
    group: "统计、设计与实验自动化"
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
    sourceId: "26-synthetic-biology-self-driving-lab"
---

# 实验室自动化与液体工作站

> Soma 云市场技能 · SOMA-SK-0103 · 统计、设计与实验自动化

## 资源先于代码

需要准确的设备型号、模块、甲板位置、板型、吸头、容器死体积、液体性质、每步体积、污染规则和机构安全限制。资源定义或校准未知时，只能设计模拟方案。

## 从实验步骤到动作

1. 建立甲板与资源树，校验孔位、容量、模块位置冲突和设备可达性。
2. 将流程拆成吸液、分液、混匀、换头、孵育和转移，保留样本—孔位追踪。
3. 针对黏稠、易挥发或起泡液体设置吸液高度、速度、预润洗和混匀，而不是套用水的参数。
4. 用模拟后端检查负体积、溢出、吸头不足、资源冲突、交叉污染和无法到达的动作。
5. 输出人工复核清单；只有操作员确认设备、耗材、校准、安全联锁和SOP后，才可转为物理执行。

## 交付与停止条件

交付板位图、试剂/耗材表、动作序列、模拟结果和人工确认点。不得把未经模拟和现场确认的代码直接用于真实设备；危险试剂、病原体或高温高压步骤服从机构SOP。
