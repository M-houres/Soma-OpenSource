---
name: network-meta-analysis
description: "构建干预网络、检查传递性与一致性，用频率学或贝叶斯模型估计相对效应与排序。"
license: Apache-2.0
compatibility: "Requires R>=4.3, netmeta, metafor. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: analyze
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "netmeta", "metafor"]
    inputs: ["研究级效应", "干预网络", "协变量/设计特征"]
    outputs: ["网络图", "一致性检验", "效应与排序"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id network-meta-analysis"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "netmeta"
        url: "https://github.com/guido-s/netmeta"
        license: "GPL-2.0"
      - name: "metafor"
        url: "https://github.com/wviechtb/metafor"
        license: "GPL-2.0"
---

# 网络 Meta 分析

## 适用范围

构建干预网络、检查传递性与一致性，用频率学或贝叶斯模型估计相对效应与排序。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究级效应；干预网络；协变量/设计特征 |
| 输出 | 网络图；一致性检验；效应与排序 |

## 工作流

1. 先画网络图，检查连通性与闭环。
2. 评估传递性：人群、干预、结局、方法是否可比。
3. 拟合网络模型，报告随机效应与异质性。
4. 做节点拆分或设计-by-treatment 一致性检验。
5. 排序概率只作辅助，不单独下结论。

## 可执行命令

```bash
Rscript scripts/nma.R --data studies.csv --out nma.rds
Rscript scripts/nma_consistency.R --fit nma.rds --out consistency.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 网络连通
- 传递性假设有讨论
- 一致性检验结果报告

## 常见错误

- 不要把排序概率当成疗效排名
- 不要忽略闭环不一致

## 上游与许可

- netmeta: https://github.com/guido-s/netmeta (GPL-2.0)
- metafor: https://github.com/wviechtb/metafor (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
