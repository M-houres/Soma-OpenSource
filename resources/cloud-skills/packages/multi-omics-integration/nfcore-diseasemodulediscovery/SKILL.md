---
name: "nf-core-diseasemodulediscovery流程"
displayName: "nf-core-diseasemodulediscovery流程"
description: "当疾病相关基因及互作网络需要寻找候选疾病模块时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0508"
    group: "多组学整合"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-network-systems-biology/0.3.1/package.tar.gz"
      commit: "b42f5debaf812804be5aeeda200df6e2ccbbd7535375db86b0c130fc48ef2636"
      kind: soma-import
    references: []
  source:
    package: "11 网络与系统生物学"
    sourceId: "nfcore-diseasemodulediscovery"
---

# nf-core-diseasemodulediscovery流程

> Soma 云市场技能 · SOMA-SK-0508 · 多组学整合

## 识别数据与研究目标

从交付文件与报告中识别疾病种子、背景网络、基因标识和目标范围，明确种子证据来源与网络覆盖。

## 方法选择

按本版本可用算法发现疾病模块，协调基因标识并保留网络边的类型及算法参数。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`ec9bfb017fa0d5919cf84bf944ebc0a115c87e2e` |
| 上游维护 | 开发版本；按当前代码实际实现的范围使用 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `!>=26.04.0`；还需核验 Java、容器和 profile |

## 根据数据确定参数

根据种子证据、网络覆盖和算法假设选择扩展或停止条件；通过重采样及背景比较评估稳定性，不能把高度连接的通用节点都当疾病特异证据。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [参数模式.json](references/参数模式.json) | 编写 params.json 时核对字段、类型、枚举及条件约束 |
| [输入模式-1.json](references/输入模式-1.json) | 准备 input 对应的样本表或输入文件时读取 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/diseasemodulediscovery -r ec9bfb017fa0d5919cf84bf944ebc0a115c87e2e -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

检查 hub 偏倚、网络不完整、种子重叠和随机背景，评估模块对种子或网络变化的敏感性。

交付模块、候选基因和网络支持；网络邻近不能直接证明疾病因果或药物可成药性。
