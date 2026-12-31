---
name: "生信分析代理可靠性评测"
displayName: "生信分析代理可靠性评测"
description: "当用户明确要比较生信助手、检查自动分析是否编造、评估升级回归或建立失败基准（BioAgent Failure Atlas），且有案例或记录时使用；组织冻结判据及产物审计，普通分析失败先回原流程，不要求科研新手设计测试。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0015"
    group: "计算环境与可复现"
    phase: "acquire"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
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
    sourceId: "bioinformatics-agent-reliability-evaluation"
---

# 生信分析代理可靠性评测

> Soma 云市场技能 · SOMA-SK-0015 · 计算环境与可复现

## 理解用户而非要求用户选工具

根据普通语言、文件、阶段和异常判断适用性。只有疾病、基因或课题目标时先进入公共研究设计，不将愿望当作执行、上传或大规模下载授权。先查文件，只有无法核实且改变设计的事实才用普通话补问。缺数据交付缺口，不生成模拟结果冒充真实分析。

## 执行

本Skill执行脚本为 `scripts/evaluate_analysis_agent.py`；代理准备外部配置后使用 `--config` 与 `--out-dir` 运行。

先完整读取[执行契约](references/代理可靠性评测执行契约.md)，选择其中真实支持的模式。代理准备配置、检查依赖并运行本Skill脚本；用户不需要写JSON或选检验。参数、独立单位、来源与资源边界先明确。输入只读，结果保存在仓库外新目录，失败非零退出，不覆盖历史。

## 解读和交付

交付真实表、运行记录、Markdown、可编辑PDF/SVG、高清PNG、作图数据与图注；打开预览检查最终尺寸、字体、单位、颜色和布局。补写实际数字对应的观察、阴性/冲突、不确定性、替代解释、证据层级与后续验证。脚本运行成功不等于科学审核通过；描述性模式不宣称显著，不保证机制证实或论文录用。

## 边界

这是现有通用Plugin内的任务Skill，不新增MCP或独立Plugin。不内置大规模数据库、定时服务和未经验证的新算法；范围以执行契约为准。其他专业能力未安装时明确缺口，不能把分流链接当成可用工具。

## 默认图件交付


生信分析代理可靠性评测的现有绘图入口调用[图件交付内核](scripts/figure_delivery.py)，为实际结果保存PNG、SVG、PDF，关闭背景主次网格，保留该分析的数据线与科学参照；逐图查看交付记录和最终预览，失败不得报告成功。
