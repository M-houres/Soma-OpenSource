---
name: "nf-core-exoseq流程"
displayName: "nf-core-exoseq流程"
description: "当已有外显子捕获测序数据，需要复核历史变异分析或恢复原项目设置时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0200"
    group: "基因组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "nfcore-exoseq"
---

# nf-core-exoseq流程

> Soma 云市场技能 · SOMA-SK-0200 · 基因组学

## 识别数据与研究目标

检查已有旧流程要求的测序数据、捕获区域、参考和样本关系，确认复现所针对的原始版本。

## 方法选择

按归档实现检查比对、校正与调用链路，对照原项目解释捕获区和过滤设置；不要把 sarek 的参数直接套入 exoseq。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`819cbac792b76cf66c840b567ed0ee9a2f620db7` |
| 上游维护 | 已归档；用于明确的历史分析或复现审查 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

从捕获试剂、区域覆盖与原报告恢复区间和过滤逻辑；缺少捕获 BED 时先查交付资料，不能把全基因组范围充当实验覆盖范围。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [原生说明](https://raw.githubusercontent.com/nf-core/exoseq/819cbac792b76cf66c840b567ed0ee9a2f620db7/README.md) | 此 revision 未提供可读取的参数 JSON；先按说明与入口核对真实接口，不套用其他流程参数 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/exoseq -r 819cbac792b76cf66c840b567ed0ee9a2f620db7 -params-file params.json
```

## 质控与解释

重点评估捕获效率、目标覆盖、重复率和可调用区域，分开技术缺失与真正阴性位点。

交付历史外显子组分析产物及限制；新项目可比较上游指向的 sarek，但迁移必须明确方法与输出差异。
