---
name: pgx-report
description: "把基因型、表型、CPIC 推荐、证据等级与局限性组织成可读的 PGx 报告，避免越界诊断。"
license: Apache-2.0
compatibility: "Requires python>=3.10, jinja2, pandas. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "jinja2", "pandas"]
    inputs: ["diplotype/表型", "药物清单", "CPIC/PharmGKB 证据"]
    outputs: ["PGx 报告", "证据表", "复核清单"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id pgx-report"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CPIC"
        url: "https://cpicpgx.org/"
        license: "CC-BY-4.0"
      - name: "PharmGKB"
        url: "https://www.pharmgkb.org/"
        license: "CC-BY-SA-4.0"
---

# PGx 报告生成与解释边界

## 适用范围

把基因型、表型、CPIC 推荐、证据等级与局限性组织成可读的 PGx 报告，避免越界诊断。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | diplotype/表型；药物清单；CPIC/PharmGKB 证据 |
| 输出 | PGx 报告；证据表；复核清单 |

## 工作流

1. 先写报告范围：仅供研究/辅助决策，不替代临床判断。
2. 逐基因呈现基因型、表型、检测方法与局限性。
3. 逐药物给出推荐、证据等级与替代方案。
4. 把未覆盖基因/药物明确列出。
5. 生成后由独立人员复核关键结论。

## 可执行命令

```bash
python scripts/pgx_report.py --input pgx.json --template report.html.j2 --out report.html
python scripts/pgx_review.py --report report.html --out review.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个结论可追溯到指南
- 检测局限性已写明
- 报告不含绝对化承诺

## 常见错误

- 不要把研究级结果写成临床确诊
- 不要遗漏阴性结果的解释边界

## 上游与许可

- CPIC: https://cpicpgx.org/ (CC-BY-4.0)
- PharmGKB: https://www.pharmgkb.org/ (CC-BY-SA-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
