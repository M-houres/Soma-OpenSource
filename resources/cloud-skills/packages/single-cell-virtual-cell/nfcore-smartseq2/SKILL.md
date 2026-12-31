---
name: "nf-core-smartseq2流程"
displayName: "nf-core-smartseq2流程"
description: "当已确认板式 Smart-seq2 测序，需要按细胞或孔位整理表达时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0429"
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
    sourceId: "nfcore-smartseq2"
---

# nf-core-smartseq2流程

> Soma 云市场技能 · SOMA-SK-0429 · 单细胞与虚拟细胞

## 识别数据与研究目标

从交付文件与报告中识别板式 Smart-seq2 数据、孔位和样本信息、参考与文库质量；不要把没有 UMI 的文库套入液滴式去重规则。

## 方法选择

依照归档实现执行比对或定量，保持单孔/单细胞映射，记录历史工具和注释版本。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`6d474839a0f5cf03a266e3314ba1d2c062d96285` |
| 上游维护 | 已归档；用于明确的历史分析或复现审查 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `>=19.10.0`；还需核验 Java、容器和 profile |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

根据每孔比对、基因检测和覆盖评估低质量细胞，结合板批次处理系统差异；无 UMI 的文库不使用分子共识去重逻辑，历史工具先核查可用性。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [原生说明](https://raw.githubusercontent.com/nf-core/smartseq2/6d474839a0f5cf03a266e3314ba1d2c062d96285/README.md) | 此 revision 未提供可读取的参数 JSON；先按说明与入口核对真实接口，不套用其他流程参数 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/smartseq2 -r 6d474839a0f5cf03a266e3314ba1d2c062d96285 -params-file params.json
```

## 质控与解释

评估基因体覆盖、建库产量、污染、基因检出和异常孔，区分技术失败与真实低 RNA 细胞。

交付该历史版本的表达与 QC；板式数据的技术噪声和计数性质需在后续比较中明确考虑。
