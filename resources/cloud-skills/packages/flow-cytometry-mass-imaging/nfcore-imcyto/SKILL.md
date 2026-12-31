---
name: "nf-core-imcyto流程"
displayName: "nf-core-imcyto流程"
description: "当成像质谱细胞术数据需要按标记通道分割细胞并提取特征时使用。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0134"
    group: "流式与质谱成像"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-spatial-omics/0.3.2/package.tar.gz"
      commit: "2f77b0ce38ce9b7ecd36109a8b11d487785ffd9d10aa1146855e49028618ea79"
      kind: soma-import
    references: []
  source:
    package: "06 空间组学"
    sourceId: "nfcore-imcyto"
---

# nf-core-imcyto流程

> Soma 云市场技能 · SOMA-SK-0134 · 流式与质谱成像

## 识别数据与研究目标

检查已有 Imaging Mass Cytometry 图像、通道到标记映射、ROI、批次和分割信息，确认信号校正需求。

## 方法选择

按流程支持的图像处理、分割和细胞特征提取路径执行，保持像素坐标、细胞标签与 marker 的对应。

先核对 [版本约定](references/流程约定.json)。

| 核对项 | 固定范围 |
|---|---|
| 上游版本 | `1.0.0`；`5d6631332b43c78f12b853594e91a7f7356d87ae` |
| 上游维护 | 未归档；使用这里固定的源码，不自动跟随新版本 |
| 本地运行 | 未进行真实分析运行；不能据本 Skill 文件声称实跑通过 |
| 引擎声明 | `>=19.10.0`；还需核验 Java、容器和 profile |
| 语法兼容 | 原生入口含历史 process/channel 写法；先核验匹配的 Nextflow 版本 |

## 根据数据确定参数

以实际通道、像素尺度与组织视野选择分割和背景条件；在代表性 ROI 复核粘连与漏分，不能把通道强度固定门槛当作所有批次的阳性定义。

| 决策与配置 | 处理要求 |
|---|---|
| 事实与缺口 | 先读现有文件和报告；不能据文件名猜实验类型、参考或样本关系；只补问无法核实且会改变分析的背景 |
| 参数来源 | 区分协议必需设置、数据估计、方法默认和研究选择；说明实际取值及理由，不要求用户填写专业参数 |
| 可执行配置 | 仅把已支持的选择映射为当前版本的原生字段；不支持的步骤另行交接，不虚构开关 |
| 阈值复核 | 默认值先评估适用性；依据质控、对照及敏感性检查调整，不能按显著结果数量调参 |

| 资料 | 使用时机 |
|---|---|
| [原生说明](https://raw.githubusercontent.com/nf-core/imcyto/5d6631332b43c78f12b853594e91a7f7356d87ae/README.md) | 此 revision 未提供可读取的参数 JSON；先按说明与入口核对真实接口，不套用其他流程参数 |

仅在已授权且配置齐备时运行。

```bash
nextflow run nf-core/imcyto -r 5d6631332b43c78f12b853594e91a7f7356d87ae -params-file params.json
```

## 质控与解释

检查热像素、背景、通道串扰、分割边界和 ROI 可比性，抽查典型与异常视野。

交付细胞级信号、空间信息和 QC；细胞邻近不直接证明相互作用，marker 阳性定义需结合对照。
