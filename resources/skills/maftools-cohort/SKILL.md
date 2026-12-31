---
name: maftools-cohort
description: "用 maftools 读取 MAF，做 oncoplot、共突变、突变特征与临床关联，处理队列异质性。"
license: Apache-2.0
compatibility: "Requires R>=4.3, maftools, data.table. Runs natively on Windows, macOS and Linux."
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
    dependencies: ["R>=4.3", "maftools", "data.table"]
    inputs: ["MAF/VCF", "临床表", "参考转录本"]
    outputs: ["oncoplot", "突变频率表", "共突变/特征结果"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id maftools-cohort"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "maftools"
        url: "https://github.com/Poissonconvi/maftools"
        license: "MIT"
---

# maftools 肿瘤突变队列分析

## 适用范围

用 maftools 读取 MAF，做 oncoplot、共突变、突变特征与临床关联，处理队列异质性。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | MAF/VCF；临床表；参考转录本 |
| 输出 | oncoplot；突变频率表；共突变/特征结果 |

## 工作流

1. 统一 MAF 版本、转录本与变异命名。
2. 过滤低深度、胚系与同义变异，记录规则。
3. 做 oncoplot 与突变频率，按队列分层。
4. 分析共突变/互斥与突变特征。
5. 把临床关联与多重比较校正一起报告。

## 可执行命令

```bash
Rscript scripts/maftools_load.R --maf cohort.maf --clinical clinical.csv --out maf.rds
Rscript scripts/maftools_plots.R --maf maf.rds --out plots/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- MAF 与参考转录本一致
- 过滤规则预先写定
- 多重比较已校正

## 常见错误

- 不要混用不同 MAF 版本的列名
- 不要把驱动基因频率当生存证据

## 上游与许可

- maftools: https://github.com/Poissonconvi/maftools (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
