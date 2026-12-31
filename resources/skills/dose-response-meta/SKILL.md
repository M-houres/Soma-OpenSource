---
name: dose-response-meta
description: "从分组或个体数据拟合线性/非线性剂量反应曲线，处理参照组与相关误差。"
license: Apache-2.0
compatibility: "Requires R>=4.3, dosresmeta, metafor. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "dosresmeta", "metafor"]
    inputs: ["剂量分组/连续剂量", "病例数与人数", "参照组"]
    outputs: ["剂量反应曲线", "非线性检验", "单位剂量效应"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id dose-response-meta"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "dosresmeta"
        url: "https://cran.r-project.org/package=dosresmeta"
        license: "GPL-2.0"
---

# 剂量反应 Meta 分析

## 适用范围

从分组或个体数据拟合线性/非线性剂量反应曲线，处理参照组与相关误差。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | 剂量分组/连续剂量；病例数与人数；参照组 |
| 输出 | 剂量反应曲线；非线性检验；单位剂量效应 |

## 工作流

1. 统一剂量单位与暴露时间窗。
2. 提取每组病例数、人数与剂量中点。
3. 用 Greenland-Longnecker 或相关矩阵处理组内相关。
4. 拟合线性与非线性模型并比较。
5. 报告参照剂量与曲线不确定性。

## 可执行命令

```bash
Rscript scripts/dose_response.R --data doses.csv --out dr.rds
Rscript scripts/dr_plot.R --fit dr.rds --out dose-response.png
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 剂量单位统一
- 参照组明确
- 组内相关已处理

## 常见错误

- 不要用组中点代替个体剂量而不说明
- 不要把非线性拟合外推到观测范围外

## 上游与许可

- dosresmeta: https://cran.r-project.org/package=dosresmeta (GPL-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
