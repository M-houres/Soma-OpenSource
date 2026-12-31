---
name: "SAM、BAM与CRAM文件处理"
displayName: "SAM、BAM与CRAM文件处理"
description: "当用户需要查看、转换、排序、索引、合并、切片或验证 SAM、BAM、CRAM 文件时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0152"
    group: "测序质控"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "01-genome-bam"
---

# SAM、BAM与CRAM文件处理

> Soma 云市场技能 · SOMA-SK-0152 · 测序质控

先查看 header、排序标记、read group、参考序列和样本名，再决定操作。CRAM 解码和重编码必须使用与文件一致的参考 FASTA。

## 常见操作边界

- 转换格式不应改变比对记录含义；转换前后对账总记录和 mapped/unmapped 数。
- 坐标索引要求坐标排序；按 read name 排序的文件不能直接建立常规区域索引。
- 合并 lane 前统一样本和 read group，合并不同样本时不能抹掉身份。
- 区域提取需说明坐标体系并保留 header。
- 标记重复与删除重复是不同动作，未确认用途时优先保留标记。

使用 samtools quickcheck 或更完整验证检查 EOF、header、排序和索引。交付处理后的文件、索引、采用的参考、操作说明及前后记录对账。
