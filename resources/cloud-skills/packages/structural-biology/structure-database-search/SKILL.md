---
name: "蛋白质结构数据库检索"
displayName: "蛋白质结构数据库检索"
description: "用于按蛋白、基因、序列或结构域检索PDB与AlphaFold DB并选择合适结构；当后续需要对接、界面分析或结构解释时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0610"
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
    sourceId: "structure-database-search"
    legacyId: "codar-structural-biology-skill-d66a62127abe"
---

# 蛋白质结构数据库检索

> Soma 云市场技能 · SOMA-SK-0610 · 结构生物学

1. 统一物种、UniProt编号、同工型和目标残基范围，避免选错蛋白版本。
2. PDB候选比较实验方法、分辨率、链覆盖、突变、配体和生物组装体。
3. AlphaFold结构检查pLDDT与PAE，低置信或柔性区域不得当作确定构象。
4. 按任务选择全长、结构域或复合物，并记录缺失残基、工程改造和坐标编号映射。
5. 输出候选结构对照表、首选理由、下载标识和已知限制。

预测结构不能替代配体诱导构象或复合物实验结构；关键结论应比较多个候选。
