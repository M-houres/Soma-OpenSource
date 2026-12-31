---
name: "nf-core-cutandrun流程"
displayName: "nf-core-cutandrun流程"
description: "当已知 CUT&RUN 或 CUT&Tag 实验，希望定位染色质靶标时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0329"
    group: "表观基因组学"
    phase: "qc"
    runtime: "nextflow"
    os: ["linux", "wsl2"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "MIT"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-epigenomics/0.3.0/package.tar.gz"
      commit: "2df304a2ba4107e5c06e7acc7fe9fc8125be56a33ca70d18641b9fda632aa8ca"
      kind: soma-import
    references: []
  source:
    package: "03 表观基因组学"
    sourceId: "nfcore-cutandrun"
---

# nf-core-cutandrun流程

> Soma 云市场技能 · SOMA-SK-0329 · 表观基因组学

## 识别数据与研究目标

记录 CUT&RUN/CUT&Tag 类型、靶标、IgG、spike-in、重复和参考，区分不同实验的背景与片段结构。

## 方法选择

选择适用的比对、片段处理和 peak caller，按真实 spike-in 来源确定归一化；不能仅因有外源 reads 就假定可做绝对比较。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `3.2.2`；`6e1125d4fee4ea7c8b70ed836bb0e92a89e3305f` |
| 上游维护 | 未归档；使用这里固定的源码，不自动跟随新版本 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `!>=23.04.0`；还需核验 Java、容器和 profile |

## 根据数据确定参数

根据实验化学、靶标、片段与 IgG 背景选择过滤和峰调用；只有设计和观测支持时使用 spike-in 校正，局部低信号不能一律用更宽松阈值补偿。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [参数模式.json](references/参数模式.json) | 编写 params.json 时核对字段、类型、枚举及条件约束 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/cutandrun -r 6e1125d4fee4ea7c8b70ed836bb0e92a89e3305f -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

核验片段大小、靶标富集、对照背景、spike-in 稳定性与重复一致性。

交付峰、轨道和 QC 及归一化依据；低背景技术仍可能产生非特异富集，差异结论受重复和对照质量限制。
