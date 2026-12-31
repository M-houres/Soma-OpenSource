---
name: "基因组浏览器与轨道制作"
displayName: "基因组浏览器与轨道制作"
description: "当用户需要把比对、变异、覆盖、注释或调控信号制作成可在 IGV/UCSC 等浏览器查看的轨道时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0032"
    group: "计算环境与可复现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-genomics/0.3.0/package.tar.gz"
      commit: "3a8db6a8586501e17cc4d214bbd65c4b88e92297c0451b87eee18dc1b64c4367"
      kind: soma-import
    references: []
  source:
    package: "01 基因组学"
    sourceId: "data-genome-browser-tracks"
    legacyId: "codar-genomics-skill-8dae37d175c2"
---

# 基因组浏览器与轨道制作

> Soma 云市场技能 · SOMA-SK-0032 · 计算环境与可复现

所有轨道必须使用同一参考构建和 contig 命名。先确认输入是 BAM/CRAM、VCF、BED/GFF、bedGraph 还是连续信号，再选择浏览器支持的排序、压缩和索引格式。

BAM/CRAM 与 VCF 保留索引；连续信号转 bigWig 前处理未排序、重叠区间和染色体长度；注释转 bigBed 时明确 BED 坐标为 0 基半开。样本名、条件、单位和归一化方式写入轨道标签或说明。

抽查已知阳性、阴性和染色体端点，排除 0/1 基偏移、chr 前缀、错误缩放和参考错配。交付轨道文件、索引或 hub/session、颜色/单位说明及用于验收的位点。
