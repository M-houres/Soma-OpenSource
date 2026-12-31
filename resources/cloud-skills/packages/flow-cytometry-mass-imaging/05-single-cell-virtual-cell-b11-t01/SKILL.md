---
name: "CyTOF归一化与双联体去除"
displayName: "CyTOF归一化与双联体去除"
description: "用于质谱流式CyTOF数据的微球归一化、去条码、双联体和异常事件过滤；当原始FCS需要批次可比化时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0122"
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
    sourceId: "05-single-cell-virtual-cell-b11-t01"
---

# CyTOF归一化与双联体去除

> Soma 云市场技能 · SOMA-SK-0122 · 流式与质谱成像

1. 检查微球通道、条码方案、事件长度、DNA、活死和时间参数是否齐全。
2. 基于微球信号随时间漂移进行归一化，保存归一化因子和失败采集段。
3. 去条码时评估分离度与交叉样本，保留不确定事件而非强制分配。
4. 结合事件长度、DNA、中心度或高斯参数识别双联体，并用已知单细胞群复核阈值。
5. 输出标准化单细胞事件、排除原因、批次诊断和处理参数。

过强过滤会选择性删除大细胞或活化群体；阈值应在各批次做敏感性检查。
