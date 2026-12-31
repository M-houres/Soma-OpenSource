---
name: redcap-api
description: "通过 REDCap API 导出项目数据、元数据、重复表单与审计日志，生成可复现的清洗输入。"
license: Apache-2.0
compatibility: "Requires R>=4.3, redcapAPI, dplyr. Runs natively on Windows, macOS and Linux."
tool_type: r
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "redcapAPI", "dplyr"]
    inputs: ["REDCap API URL", "token（用户环境变量）", "项目元数据"]
    outputs: ["原始导出 CSV", "字段字典", "校验日志"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id redcap-api"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "redcapAPI"
        url: "https://github.com/redcapAPI/redcapAPI"
        license: "MIT"
---

# REDCap API 数据导出与校验

## 适用范围

通过 REDCap API 导出项目数据、元数据、重复表单与审计日志，生成可复现的清洗输入。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | REDCap API URL；token（用户环境变量）；项目元数据 |
| 输出 | 原始导出 CSV；字段字典；校验日志 |

## 工作流

1. 从环境变量读取 token，不写进脚本或仓库。
2. 先导出 metadata 与 instrument 列表，确认字段类型与重复表单。
3. 导出 records、重复表单与 audit log，记录导出时间。
4. 检查必填、范围、日期逻辑与重复记录。
5. 把清洗规则写成独立脚本，保留原始文件只读。

## 可执行命令

```bash
Rscript scripts/redcap_export.R --url $REDCAP_URL --token $REDCAP_TOKEN --out raw/
Rscript scripts/redcap_validate.R --raw raw/ --metadata metadata.csv
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- token 未出现在日志
- 重复表单按 record id 对齐
- audit log 时间与导出时间一致

## 常见错误

- 不要用项目 token 读其他项目
- 不要在导出后直接改原始 CSV

## 上游与许可

- redcapAPI: https://github.com/redcapAPI/redcapAPI (MIT)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
