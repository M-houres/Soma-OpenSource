---
name: define-xml
description: "生成 define.xml 2.1 元数据，覆盖数据集、变量、codelist、method 与注释，供监管递交和内部复用。"
license: Apache-2.0
compatibility: "Requires R>=4.3, metacore, xportr, Pinnacle 21 Community（可选）. Runs natively on Windows, macOS and Linux."
tool_type: cli
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: report
    runtime: r
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["R>=4.3", "metacore", "xportr", "Pinnacle 21 Community（可选）"]
    inputs: ["SDTM/ADaM 数据集", "变量元数据", "受控术语版本"]
    outputs: ["define.xml", "define.pdf（可选）", "校验报告"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id define-xml"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "CDISC define-XML"
        url: "https://github.com/cdisc-org/define-XML"
        license: "Apache-2.0"
---

# define.xml 与递交元数据

## 适用范围

生成 define.xml 2.1 元数据，覆盖数据集、变量、codelist、method 与注释，供监管递交和内部复用。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | SDTM/ADaM 数据集；变量元数据；受控术语版本 |
| 输出 | define.xml；define.pdf（可选）；校验报告 |

## 工作流

1. 从数据集 specs 生成变量级元数据，不手工拼 XML。
2. 补齐 origin、derivation、comment 与 codelist。
3. 把 SDTM 与 ADaM 的 define 分开生成，再合并审阅。
4. 跑结构校验，修复重复 OID、缺失 method 与非法 codelist。
5. 冻结 define.xml 并与数据集哈希一起归档。

## 可执行命令

```bash
Rscript scripts/build_define.R --specs specs.xlsx --datasets adam/ --out define.xml
java -jar pinnacle21.jar --define define.xml --data adam/ --out validation/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个 dataset 有唯一 OID
- 每个 variable 有 origin
- codelist 与数据集取值一致

## 常见错误

- 不要手改生成的 define.xml 而不回写 specs
- 不要混用不同 IG 版本的 codelist

## 上游与许可

- CDISC define-XML: https://github.com/cdisc-org/define-XML (Apache-2.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
