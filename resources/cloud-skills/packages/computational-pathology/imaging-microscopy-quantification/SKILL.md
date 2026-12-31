---
name: "生物显微图像处理与定量"
displayName: "生物显微图像处理与定量"
description: "当用户需要对显微图像或ImageJ、CellProfiler输出进行强度、形态、细胞计数和组间统计分析时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1001"
    group: "计算病理"
    phase: "qc"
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
    sourceId: "imaging-microscopy-quantification"
    legacyId: "codar-ai-medical-imaging-skill-822421b455be"
---

# 生物显微图像处理与定量

> Soma 云市场技能 · SOMA-SK-1001 · 计算病理

划痕实验的空白面积、时间点配对与闭合率任务，转入同插件的[细胞划痕面积与闭合率分析](../细胞划痕面积与闭合率分析/SKILL.md)，不在此重复建立流程。

确认像素尺寸、通道、位深、曝光、z/time 结构和独立实验单位。处理原始强度图时避免保存覆盖原件，并记录任何背景扣除、平场和反卷积。

用阴性/阳性视野确定阈值或分割规则，再冻结参数批量运行。强度比较需排除饱和并保持曝光可比；对象形态统计要说明边界对象、粘连和小碎片处理。

随机抽取每个批次、条件和质量极端视野进行 mask 叠加检查。CellProfiler/ImageJ 导出还需核对图像—对象关系、单位和对象 ID。

交付每图像/对象结果、参数、质控叠加和组间汇总。统计比较以独立培养、动物或患者为单位，不以视野和细胞数制造伪重复。
