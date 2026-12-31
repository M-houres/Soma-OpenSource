---
name: "蛋白质丰度定量"
displayName: "蛋白质丰度定量"
description: "当用户需要把肽段强度、谱图计数或 label-free 信号汇总为可比较的蛋白丰度，并处理跨运行匹配、归一化和缺失时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0550"
    group: "蛋白质组学"
    phase: "validate"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-proteomics/0.3.0/package.tar.gz"
      commit: "13acc5e363444fccce5b99bf7b95eef65fdff48ff35a9142b31e535c2f02f157"
      kind: soma-import
    references: []
  source:
    package: "07 蛋白质组学"
    sourceId: "07-proteomics-protein-quantification"
---

# 蛋白质丰度定量

> Soma 云市场技能 · SOMA-SK-0550 · 蛋白质组学

## 先选定量定义

明确输入是峰面积、肽段强度、谱图计数、LFQ intensity 还是绝对标准品结果；同时确定蛋白群规则、实验单位、主要比较和是否允许跨运行匹配。

## 汇总与比较

1. 去除不符合鉴定阈值的肽段，说明共享肽段如何处理。
2. 依据设计选择 MaxLFQ、肽段层模型、MSstats 或谱图计数方法；同一项目只保留一个主要丰度定义。
3. 使用 match-between-runs 时，仅在色谱、分级和仪器条件兼容的运行间转移，记录 RT 窗口、匹配率和转移来源；比较关闭 M-B-R 后结论是否稳定。
4. 依据总量、参考样或稳健分布选择归一化，避免把全局生物变化强行抹平。
5. 区分随机缺失和低丰度缺失；插补必须在统计验证内部完成并做不插补敏感性分析。
6. 在独立样本层估计效应、置信区间和多重检验结果。

## 结果复核

检查动态范围、QC CV、运行相关性、缺失依赖强度、M-B-R 转移蛋白比例、批次和关键蛋白的肽段一致性。

## 交付

提供蛋白丰度矩阵、肽段汇总规则、LFQ/M-B-R 参数、归一化与缺失处理、差异结果及敏感性分析。转移信号和插补值必须可识别。
