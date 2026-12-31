---
name: "nf-core-diaproteomics流程"
displayName: "nf-core-diaproteomics流程"
description: "当已确认 DIA 质谱与谱图库，需要色谱对齐及蛋白定量时使用。"
license: "MIT"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0560"
    group: "蛋白质组学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-proteomics/0.3.0/package.tar.gz"
      commit: "13acc5e363444fccce5b99bf7b95eef65fdff48ff35a9142b31e535c2f02f157"
      kind: soma-import
    references: []
  source:
    package: "07 蛋白质组学"
    sourceId: "nfcore-diaproteomics"
---

# nf-core-diaproteomics流程

> Soma 云市场技能 · SOMA-SK-0560 · 蛋白质组学

## 识别数据与研究目标

从交付文件与报告中识别 DIA mzML、谱图库或匹配的 DDA 建库材料、iRT 信息和样本设计，核对 SWATH 窗口与库的兼容性。

## 方法选择

按固定版本的 OpenSWATH、PyProphet 和 DIAlignR 链路处理搜索、FDR 与色谱对齐，明确是否启用建库和蛋白统计。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `1.2.4`；`58b18dd02583ad4288949aa31471bcec375705cc` |
| 上游维护 | 未归档；使用这里固定的源码，不自动跟随新版本 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `>=20.04.0`；还需核验 Java、容器和 profile |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

结合采集窗口、iRT 和库覆盖确定提取与对齐设置，按 decoy 校准错误控制；留意低丰度缺失，不能因对齐成功就忽略错误匹配。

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
nextflow run nf-core/diaproteomics -r 58b18dd02583ad4288949aa31471bcec375705cc -params-file params.json
```

模式文件的许可见 [LICENSE](LICENSE)。

## 质控与解释

检查保留时间校准、峰组质量、肽/蛋白错误控制和跨样本缺失，不把全局与逐run FDR 混为一谈。

交付肽段定量、支持的蛋白统计和图表；谱图库覆盖限制影响未检出解释，差异分析需对应实验重复。
