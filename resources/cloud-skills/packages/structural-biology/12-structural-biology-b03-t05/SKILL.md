---
name: "蛋白质序列逆折叠设计"
displayName: "蛋白质序列逆折叠设计"
description: "用于固定或部分固定蛋白骨架上的序列反向折叠，并结合LigandMPNN或约束保护功能位点；当用户需要骨架序列设计时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0622"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "12-structural-biology-b03-t05"
---

# 蛋白质序列逆折叠设计

> Soma 云市场技能 · SOMA-SK-0622 · 结构生物学

1. 检查骨架完整性、链定义和设计区域，锁定催化、配体接触、二硫键及用户指定残基。
2. 按目标选择ProteinMPNN或LigandMPNN，设置温度、每个骨架的序列数和随机种子。
3. 生成多样序列并去重，统计位点熵、序列恢复率、疏水核心和不期望基序。
4. 用结构回折叠检查骨架保持、界面置信和多聚体一致性，再做表达与聚集风险过滤。
5. 输出候选序列、固定位置、设计参数和多指标排名。

模型分数不能替代实验表达、折叠和功能测定；不要只保留最像天然序列的候选。
