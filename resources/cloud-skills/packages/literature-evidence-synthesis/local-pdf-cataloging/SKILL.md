---
name: "本地文献 PDF 整理编目"
displayName: "本地文献 PDF 整理编目"
description: "只读扫描本地 PDF 目录，规范化 DOI 去重，复制重命名并生成作者、通讯、摘要和关键词清单。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1056"
    group: "文献与证据综合"
    phase: "analyze"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.18/package.tar.gz"
      commit: "b535f4f2155d0353f4d520eab5bd790b44f8a0d787f431f079e439aead6611c1"
      kind: soma-import
    references: []
  source:
    package: "codar-science-core"
    sourceId: "local-pdf-cataloging"
---

# 本地文献 PDF 整理编目

> Soma 云市场技能 · SOMA-SK-1056 · 文献与证据综合

对象是已经在本机的 PDF。整个流程以「原件只读、成果另存」为底线。没有执行环境时，交付编目方案与脚本草稿，不声称已处理。

## 安全规则

- 输入目录只读：不重命名、不移动、不覆盖、不删除。
- 输出必须是新目录，与输入目录相同时拒绝执行。
- 重复文件只标记，所有文件都进入清单。
- 动手前先对少量样本试运行，把重命名预览表给用户确认。

## 元数据来源与可信度

1. PDF 内嵌元数据与首页文字，用于题名、作者、期刊、年份、DOI。
2. DOI 存在时，可用登记机构的元数据交叉核对；联网查询只发送 DOI。
3. 通讯作者只取文中明确标注者（星号、邮件、correspondence 说明）；不按作者顺序或最后一位作者推断。找不到写「未识别」。
4. 摘要与关键词保持原文语种；作者给了关键词就用，没有再从题名与摘要自动提取，并在「关键词来源」列写「自动提取」。
5. 扫描版 PDF 没有文本层，标为「需文字识别」，不编造。

## 命名与清单

命名建议：`题名__第一通讯作者__期刊__年份.pdf`。替换系统不允许的字符，压缩空白，去掉末尾的句点与空格，限制总长度并保证唯一。清单列：原路径、新文件名、题名、作者、第一通讯作者、期刊、年份、DOI、摘要、关键词、关键词来源、是否疑似重复、处理备注。

## 去重

先规范化 DOI（小写、去网址前缀与末尾标点）再比较。无 DOI 的按题名与年份提示「疑似」，但不当作确定重复。

## 交付

新目录中的重命名副本、Excel 清单、处理日志（成功、失败、未识别项）。Excel 的生成细节转「Excel 工作簿处理」。
