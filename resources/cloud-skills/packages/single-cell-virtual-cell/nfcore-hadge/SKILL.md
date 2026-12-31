---
name: "nf-core-hadge流程"
displayName: "nf-core-hadge流程"
description: "当单细胞混样数据需要借助基因型或样本标签恢复供者身份时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0425"
    group: "单细胞与虚拟细胞"
    phase: "qc"
    runtime: "nextflow"
    os: ["linux", "wsl2"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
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
    sourceId: "nfcore-hadge"
---

# nf-core-hadge流程

> Soma 云市场技能 · SOMA-SK-0425 · 单细胞与虚拟细胞

## 识别数据与研究目标

从交付文件与报告中识别单细胞数据、供者基因型或 hashing 信息以及文库/池映射，明确哪些身份已知、哪些待推断。

## 方法选择

按本版本支持的遗传与标签拆分方法组合结果，协调方法之间的标签并保留未确定和 doublet 状态。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `0.2.0`；`6441e66e4ee5ae70490a630da6a64fa2d4d8eea9` |
| 上游维护 | 未归档；使用这里固定的源码，不自动跟随新版本 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |

## 根据数据确定参数

按 hashing 背景、供者覆盖和标签分离程度决定身份置信与 doublet 判定；方法冲突保留未确定标签，不能为凑齐供者数强制分配细胞。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [原生说明](https://raw.githubusercontent.com/nf-core/hadge/6441e66e4ee5ae70490a630da6a64fa2d4d8eea9/README.md) | 此 revision 未提供可读取的参数 JSON；先按说明与入口核对真实接口，不套用其他流程参数 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/hadge -r 6441e66e4ee5ae70490a630da6a64fa2d4d8eea9 -params-file params.json
```

## 质控与解释

检查每个供者的读段/细胞支持、标签背景、遗传信号和冲突，避免强行给低置信细胞分配身份。

交付细胞到供者的映射与置信信息；拆分身份不等于细胞类型，后续统计仍以独立供者为实验单位。
