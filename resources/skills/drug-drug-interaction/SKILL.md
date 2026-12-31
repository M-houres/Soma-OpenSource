---
name: drug-drug-interaction
description: "按机制、严重程度与证据质量核查 DDI，区分药代/药效、禁忌/需监测，并给出替代方案。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas. Runs natively on Windows, macOS and Linux."
tool_type: mixed
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: interpret
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas"]
    inputs: ["药物清单与剂量", "合并症/肝肾功能", "DDI 知识库"]
    outputs: ["DDI 分级表", "机制说明", "替代/监测建议"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id drug-drug-interaction"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "DrugBank"
        url: "https://go.drugbank.com/"
        license: "commercial"
      - name: "LiverTox"
        url: "https://www.ncbi.nlm.nih.gov/books/NBK547852/"
        license: "public-domain"
---

# 药物相互作用核查与分级

## 适用范围

按机制、严重程度与证据质量核查 DDI，区分药代/药效、禁忌/需监测，并给出替代方案。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 药物清单与剂量；合并症/肝肾功能；DDI 知识库 |
| 输出 | DDI 分级表；机制说明；替代/监测建议 |

## 工作流

1. 先规范化药品通用名与剂量。
2. 按 CYP/转运体机制与药效叠加分类。
3. 用至少两个来源核对严重程度，记录不一致。
4. 对禁忌级 DDI 给出替代方案。
5. 把监测指标与时间窗写进建议。

## 可执行命令

```bash
python scripts/ddi_check.py --meds meds.csv --out ddi.csv
python scripts/ddi_report.py --ddi ddi.csv --out ddi-report.md
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 通用名规范化完成
- 严重程度有来源
- 替代方案考虑适应证

## 常见错误

- 不要只查一个数据库就下结论
- 不要把理论机制当成临床事件证据

## 上游与许可

- DrugBank: https://go.drugbank.com/ (commercial)
- LiverTox: https://www.ncbi.nlm.nih.gov/books/NBK547852/ (public-domain)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
