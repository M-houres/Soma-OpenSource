---
name: "显微影像数据管理"
displayName: "显微影像数据管理"
description: "当用户需要整理、入库、检索、标注、共享或导出显微影像及其元数据时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0979"
    group: "医学影像与智能"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-ai-medical-imaging/0.3.1/package.tar.gz"
      commit: "f4eb75c4ba3de102e3a1985cae68659f358b7cd7e66989aec9406859e5d1b004"
      kind: soma-import
    references: []
  source:
    package: "20 AI医学影像"
    sourceId: "imaging-microscopy-data-management"
    legacyId: "codar-ai-medical-imaging-skill-fa0c7475f84c"
---

# 显微影像数据管理

> Soma 云市场技能 · SOMA-SK-0979 · 医学影像与智能

先确定影像层级、用户权限、元数据规范和操作是读取、导入、注释、共享还是导出。使用 OMERO 等影像管理平台时，写操作前列出服务器、project/dataset、对象 ID 和预期变化，避免按模糊名称批量修改。

导入时保留原始文件之间的关系，以及通道、时间、z、像素尺寸和采集条件；大图或金字塔格式需先确认服务端支持。ROI、表格和标签使用稳定对象 ID 关联，受控词表与自由文本分开，并记录标注者、版本和坐标系。

批量任务先在一个测试对象上验证创建、链接、权限和重复执行行为。中途失败时保存已完成 ID 和失败原因，不直接全量重跑造成重复导入。交付对象清单、层级关系、元数据/注释 schema、权限设置、成功与失败项；导出时分别说明原始像素、渲染图、ROI 和元数据是否齐全。
