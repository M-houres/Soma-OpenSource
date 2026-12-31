---
name: "nf-core-kmermaid流程"
displayName: "nf-core-kmermaid流程"
description: "当需要比较序列集合或样本相似性，已有读段或组装时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0280"
    group: "比较基因组与进化"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "nfcore-kmermaid"
---

# nf-core-kmermaid流程

> Soma 云市场技能 · SOMA-SK-0280 · 比较基因组与进化

## 识别数据与研究目标

从交付文件与报告中识别待比较序列集合、物种跨度和相似性用途，明确输入是 reads、组装还是其他序列。

## 方法选择

核对本版本支持的 k-mer 统计与比较方法，选择能反映目标尺度的参数，并保持样本预处理一致。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `0.1.0-alpha`；`e1f736c5c694037d548af53e8d1d1cacf120327f` |
| 上游维护 | 未归档；使用这里固定的源码，不自动跟随新版本 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `>=20.07.1`；还需核验 Java、容器和 profile |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

按序列长度、物种距离、错误率与资源选择 k-mer 长度和统计规模；比较合理候选设置的稳定性，不把技术深度差异直接解释为物种差异。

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
nextflow run nf-core/kmermaid -r e1f736c5c694037d548af53e8d1d1cacf120327f -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

评估测序深度、污染、重复序列和低复杂度对距离的影响，检查相似性矩阵是否受数据量主导。

输出 k-mer 比较结果与聚类解释；序列相似性不是物种鉴定或系统发育关系的充分证据。
