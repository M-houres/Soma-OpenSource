---
name: "nf-core-genephylomodeler流程"
displayName: "nf-core-genephylomodeler流程"
description: "当同源序列和系统树用于检验进化模型或自然选择时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0291"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-population-genetics/0.3.2/package.tar.gz"
      commit: "dc70a02bcb9823a0167a2529018edee8bc0ae9fdd67bb1bac191c488f20e2722"
      kind: soma-import
    references: []
  source:
    package: "02 群体遗传学"
    sourceId: "nfcore-genephylomodeler"
---

# nf-core-genephylomodeler流程

> Soma 云市场技能 · SOMA-SK-0291 · 比较基因组与进化

## 识别数据与研究目标

从交付文件与报告中识别同源多序列比对、物种/基因树和待检验分支，确认蛋白编码分析中的阅读框与密码子对应。

## 方法选择

按流程支持的方法拟合进化模型并检验选择，明确零假设、分支或位点设定；防止先看结果再任意选择检验对象。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`f423562fa3bed5c941429f0ef60d86ece8da4902` |
| 上游维护 | 开发版本；按当前代码实际实现的范围使用 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `!>=25.04.0`；还需核验 Java、容器和 profile |

## 根据数据确定参数

先依据生物问题规定分支、位点与假设，再检查比对质量并选择模型；报告多重检验和替代模型敏感性，不能围绕显著结果重定义检验。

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
nextflow run nf-core/genephylomodeler -r f423562fa3bed5c941429f0ef60d86ece8da4902 -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

检查错配、重组、饱和和树拓扑不确定性，记录模型收敛、参数边界和多重比较校正。

输出模型估计、检验和敏感性分析；选择信号不是具体适应性机制的直接证明。
