---
name: imaging-model-external-validation
description: "在独立中心/扫描仪/时间段验证影像模型，报告判别、校准、亚组与失败模式。"
license: Apache-2.0
compatibility: "Requires python>=3.10, pandas, scikit-learn, matplotlib. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: validate
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "pandas", "scikit-learn", "matplotlib"]
    inputs: ["锁定模型", "外部数据", "预处理参数"]
    outputs: ["外部验证指标", "校准曲线", "亚组分析", "失败案例"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id imaging-model-external-validation"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "TRIPOD+AI"
        url: "https://www.tripod-statement.org/"
        license: "CC-BY-4.0"
---

# 影像模型外部验证

## 适用范围

在独立中心/扫描仪/时间段验证影像模型，报告判别、校准、亚组与失败模式。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 锁定模型；外部数据；预处理参数 |
| 输出 | 外部验证指标；校准曲线；亚组分析；失败案例 |

## 工作流

1. 冻结模型与预处理，不在外部集调参。
2. 检查外部集的人群、扫描仪与标签定义。
3. 报告 AUC、校准、决策曲线与置信区间。
4. 按中心/设备/亚组分层。
5. 列出失败案例与部署限制。

## 可执行命令

```bash
python scripts/external_validation.py --model model.pt --data external/ --out metrics.json
python scripts/calibration.py --pred preds.csv --out calibration.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 模型与预处理冻结
- 外部集独立
- 校准与判别同时报告

## 常见错误

- 不要用外部集选阈值
- 不要把判别好等同于临床可用

## 上游与许可

- TRIPOD+AI: https://www.tripod-statement.org/ (CC-BY-4.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
