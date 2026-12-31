---
name: "科研软件开发与测试"
displayName: "科研软件开发与测试"
description: "当用户需要编写、重构或验证用于生物医学分析的科研软件、命令行工具或数据处理代码时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0021"
    group: "机器学习与数据科学"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "software-engineering-testing"
---

# 科研软件开发与测试

> Soma 云市场技能 · SOMA-SK-0021 · 机器学习与数据科学

从输入输出契约和一个已知答案的小样例开始。解析、核心计算和文件写出应能分别测试，避免把所有逻辑塞进一条脚本路径。

测试至少覆盖：正常样例、空输入、边界值、格式错误、重复记录和一个会触发失败的样例。数值算法声明容差，随机算法固定种子并测试统计性质；生物信息文件同时检查坐标、参考版本和样本顺序。

重构前建立能复现当前正确行为的回归测试，重构后比较结果而不只比较是否退出成功。性能优化使用代表性规模测量时间和内存，不能牺牲正确性。

交付代码、可执行入口、测试、依赖版本和已知限制。测试数据使用合成或获授权数据，不得放入真人基因型、临床记录或密钥。
