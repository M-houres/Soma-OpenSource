---
name: "nf-core-denovohybrid流程"
displayName: "nf-core-denovohybrid流程"
description: "当同一样本有长读和短读数据，希望重建基因组并评估历史混合组装路径时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0164"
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
    sourceId: "nfcore-denovohybrid"
---

# nf-core-denovohybrid流程

> Soma 云市场技能 · SOMA-SK-0164 · 基因组学

## 识别数据与研究目标

从现有材料整理同一样本的长读、短读和预期基因组规模，记录倍性与污染风险；核查归档版本实际完成的功能。

## 方法选择

只使用该历史 revision 已实现的组装和修正路径，明确各数据类型参与的步骤；开发中未完成的分支不作为可运行承诺。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`92996210dcbb9dededdefb9169527645afd24cde` |
| 上游维护 | 已归档；用于明确的历史分析或复现审查 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `>=0.32.0`；还需核验 Java、容器和 profile |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

根据长短读覆盖、错误率和倍性评估是否适合混合修正；组装长度与完整性用于复核，不能仅优化 N50，也不能为缺失数据臆造覆盖参数。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [原生说明](https://raw.githubusercontent.com/nf-core/denovohybrid/92996210dcbb9dededdefb9169527645afd24cde/README.md) | 此 revision 未提供可读取的参数 JSON；先按说明与入口核对真实接口，不套用其他流程参数 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/denovohybrid -r 92996210dcbb9dededdefb9169527645afd24cde -params-file params.json
```

## 质控与解释

评估组装完整性、污染、覆盖与结构一致性，分别观察短读校正和长读跨重复的证据。

输出能够确认的组装结果或复现阻塞说明；高 N50 不能单独证明结构正确，不能以现代流程参数替代旧版本接口。
