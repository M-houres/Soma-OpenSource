---
name: "蛋白质结构预处理"
displayName: "蛋白质结构预处理"
description: "用于对接、模拟或结构分析前修复PDB/mmCIF结构、确定质子化和处理缺失成分；当原始结构不能直接计算时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0612"
    group: "结构生物学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-structural-biology/0.3.0/package.tar.gz"
      commit: "a58614f8892dcf62c5185434a92ec6d4a787abf1d5e9fd83e3c55ffd8d5655e0"
      kind: soma-import
    references: []
  source:
    package: "12 结构生物学"
    sourceId: "structure-preprocessing"
    legacyId: "codar-structural-biology-skill-e59ef60f44c1"
---

# 蛋白质结构预处理

> Soma 云市场技能 · SOMA-SK-0612 · 结构生物学

需要在 PDB 与 mmCIF 之间转换、提取序列、选择生物学组装体或编辑结构时，先读取[结构读写与编辑规则](references/结构读写与编辑规则.md)。

1. 选择正确生物组装体、链、配体和构象，建立原始到处理后残基编号映射。
2. 检查缺失原子、残基、替代构象、非标准残基、金属、共价连接和晶体水。
3. 依据实验pH确定质子化与互变异构体，重点复核活性位点和组氨酸。
4. 缺失环区仅在任务需要时建模，并用多构象或不确定性标记保留影响。
5. 输出处理结构、变更日志、质子化选择和待人工确认项。

不要无记录地删除辅因子、水或金属；这些成分可能决定对接和催化结果。
