---
name: "FCS数据质量控制与转换"
displayName: "FCS数据质量控制与转换"
description: "用于读取FCS文件、审核通道与补偿信息、评估采集质量并完成合理变换；当流式或质谱流式数据进入分析前使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0123"
    group: "流式与质谱成像"
    phase: "analyze"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-immunomics/0.3.0/package.tar.gz"
      commit: "0fa0a6e98cae6cb1685fabfc1c6f76c0544bdd02b5622a70dad218b0aca63e44"
      kind: soma-import
    references: []
  source:
    package: "16 免疫组学"
    sourceId: "immunology-flow-data-qc"
    legacyId: "codar-immunomics-skill-1c670551ea1b"
---

# FCS数据质量控制与转换

> Soma 云市场技能 · SOMA-SK-0123 · 流式与质谱成像

1. 读取FCS版本、事件数、参数、标记、量程、补偿矩阵和采集时间，统一通道命名。
2. 检查时间漂移、流速异常、饱和、零值、边界事件和批次差异，标记需排除区间。
3. 流式数据核对单染对照并应用补偿/解混；质谱流式数据检查信号漂移和珠子通道。
4. 根据数据类型选择logicle、arcsinh或不变换，记录每个通道参数。
5. 输出清洗后FCS或矩阵、通道字典、QC图和处理日志。

补偿、解混和数值变换是不同步骤；不能靠后续门控掩盖采集或补偿错误。
