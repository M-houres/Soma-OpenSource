---
name: "生物医学知识图谱与RAG"
displayName: "生物医学知识图谱与RAG"
description: "当用户需要把论文、数据库和内部资料组织成可检索的生物医学知识图谱或 RAG 问答系统时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1021"
    group: "文献与证据综合"
    phase: "acquire"
    runtime: "reference"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: []
    inputs: ["not-declared"]
    outputs: ["not-declared"]
    rights-basis: "soma-owned-or-authorized"
    upstream-license: "Apache-2.0"
    upstream:
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "biomedical-knowledge-graph-rag"
---

# 生物医学知识图谱与RAG

> Soma 云市场技能 · SOMA-SK-1021 · 文献与证据综合

## 先确定知识边界

列出允许进入系统的资料、更新时间、实体类型和关系方向。例如“药物—靶点”与“靶点—药物”可以互查，但证据和语义不能混成一个无方向关系。基因、疾病、药物优先保存稳定标识和同义词，不能只依赖显示名称。

## 构建与检索

1. 对文档保留标题、版本、章节或记录 ID，分块不能切断表格行、定义或证据上下文。
2. 对实体做物种、基因组版本和数据库命名消歧；关系同时记录证据出处和证据类型。
3. 先用关键词/过滤条件缩小范围，再做向量召回和重排；需要精确字段时直接查询结构化数据。
4. 回答时把原文事实、跨证据综合和模型推断分开，并让每个关键判断能定位到记录或段落。

## 评估

准备同义词、否定描述、冲突证据和“资料中没有答案”的问题。分别检查召回、实体链接、引用正确性和拒答，不能只评价文字是否流畅。
