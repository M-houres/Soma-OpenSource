---
name: ibsi-claim-reporting
description: "按 IBSI 与 CLAIM 清单报告影像采集、预处理、特征、建模、验证与可重复性。"
license: Apache-2.0
compatibility: "Requires CLAIM checklist, IBSI reference values. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: cli
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["CLAIM checklist", "IBSI reference values"]
    inputs: ["研究方案", "特征/模型结果", "代码与参数"]
    outputs: ["CLAIM 对照表", "IBSI 参数表", "可重复性声明"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id ibsi-claim-reporting"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CLAIM"
        url: "https://www.radiomics.world/"
        license: "CC-BY-4.0"
      - name: "IBSI"
        url: "https://theibsi.github.io/"
        license: "CC-BY-4.0"
---

# IBSI/CLAIM 影像组学报告规范

## 适用范围

按 IBSI 与 CLAIM 清单报告影像采集、预处理、特征、建模、验证与可重复性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 研究方案；特征/模型结果；代码与参数 |
| 输出 | CLAIM 对照表；IBSI 参数表；可重复性声明 |

## 工作流

1. 逐条核对 CLAIM 清单并标页码。
2. 列出所有影像采集与重建参数。
3. 报告特征提取软件、版本与参数。
4. 说明训练/验证划分与外部验证。
5. 公开代码与参数，至少提供可复现包。

## 可执行命令

```bash
python scripts/claim_check.py --manuscript manuscript.docx --out claim.csv
python scripts/ibsi_params.py --params params.yaml --out ibsi.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 采集参数完整
- 特征参数可复现
- 外部验证单独报告

## 常见错误

- 不要只报 AUC 不报校准
- 不要把内部交叉验证称为外部验证

## 上游与许可

- CLAIM: https://www.radiomics.world/ (CC-BY-4.0)
- IBSI: https://theibsi.github.io/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
