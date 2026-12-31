---
name: "科研计算环境与工作流"
displayName: "科研计算环境与工作流"
description: "当用户需要建立可复现的科研计算环境、容器、工作流编排和运行记录时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0040"
    group: "计算环境与可复现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "infrastructure-workflows"
---

# 科研计算环境与工作流

> Soma 云市场技能 · SOMA-SK-0040 · 计算环境与可复现

## 最小可复现单元

把软件与数据库版本、参考资源、输入清单、参数和资源需求写入配置，而不是散落在命令历史或个人路径中。容器或锁文件固定运行环境，参考文件另记录版本与校验信息。

工作流中的每一步应声明输入、输出、失败条件和可重跑边界。中间结果只有在输入与参数未变时才能复用；随机过程固定种子，队列任务保留退出码和标准错误。

先用足以覆盖主要分支的小数据运行，确认断点续跑不会重复或跳过步骤，再扩大到完整数据。交付环境定义、入口命令、配置示例、运行日志位置和资源估计，使另一台机器不依赖作者的目录结构也能复现。
