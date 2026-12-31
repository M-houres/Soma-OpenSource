---
name: "nf-core-abotyper流程"
displayName: "nf-core-abotyper流程"
description: "当长读长测序需要研究血型或红细胞抗原相关等位基因时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0763"
    group: "免疫组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "nfcore-abotyper"
---

# nf-core-abotyper流程

> Soma 云市场技能 · SOMA-SK-0763 · 免疫组学

## 识别数据与研究目标

从交付文件与报告中识别 ONT 数据、参考和样本信息，明确目标血型系统及技术覆盖，核对临床验证需求。

## 方法选择

依据该版本支持的血型/抗原位点和分型方式处理，保留等位基因、单倍型及复杂结构的支持证据。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `dev`；`3a9a73a91b798ef2c17a48dc1104c4e7e1799d08` |
| 上游维护 | 开发版本；按当前代码实际实现的范围使用 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `!>=25.10.4`；还需核验 Java、容器和 profile |

## 根据数据确定参数

依据目标系统的位点覆盖、单倍型支持和结构复杂性确定可分辨等级；不足以区别的等位保留多解，科研结果不能替代验证后的临床血型检测。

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
nextflow run nf-core/abotyper -r 3a9a73a91b798ef2c17a48dc1104c4e7e1799d08 -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

检查位点覆盖、比对歧义、相位、低质量区域与等位基因数据库限制。

交付基因组分型候选及不确定性；推断抗原表型不能直接替代血清学验证或输血决策。
