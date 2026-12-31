---
name: "单细胞公共数据检索"
displayName: "单细胞公共数据检索"
description: "当用户需要在 CELLxGENE 等公共图谱中查找符合组织、疾病、细胞类型和供体条件的数据，并判断其能否用于再分析或参考映射时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0438"
    group: "单细胞与虚拟细胞"
    phase: "acquire"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-single-cell-virtual-cell/0.3.2/package.tar.gz"
      commit: "df33ba85d152cbbb327f66e545faed71708fc87cb1939afec068535a12eef1d1"
      kind: soma-import
    references: []
  source:
    package: "05 单细胞与虚拟细胞"
    sourceId: "single-cell-public-data"
    legacyId: "codar-single-cell-virtual-cell-skill-a2220a8d9b3b"
---

# 单细胞公共数据检索

> Soma 云市场技能 · SOMA-SK-0438 · 单细胞与虚拟细胞

## 把需求变成检索条件

明确物种、组织、疾病、assay、细胞类型、供体特征、所需数据层和用途。用于参考映射时重视标签与组织匹配；用于差异分析时必须有足够独立供体和条件元数据。

## 检索与筛选

1. 先查 collection，再核对具体 dataset 的版本、细胞数、供体数和处理流程。
2. 使用受控词表处理组织、疾病和细胞类型同义词，避免只按标题搜索。
3. 下载前确认 X/层中是原始计数还是归一化值，并检查条形码、基因 ID 和供体字段。
4. 对同一研究的重复发布或不同处理版本去重，记录更新时间和许可。
5. 核对数据是否经过子集化、是否缺少低质量或未注释细胞，以及这些选择会不会影响目标问题。

## 复用判定与交付

提供数据集标识、筛选条件、供体和细胞组成、可用数据层、许可及下载方式。若只有细胞级标签而缺少供体/条件，不得建议做组间推断统计；应明确其仅适合探索或参考注释。
