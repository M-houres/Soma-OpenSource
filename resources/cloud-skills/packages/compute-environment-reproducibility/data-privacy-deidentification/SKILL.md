---
name: "科研数据隐私与脱敏"
displayName: "科研数据隐私与脱敏"
description: "当用户需要识别、移除或降低科研数据中的个人身份、基因组再识别和敏感元数据风险时使用。"
license: "Apache-2.0"
tool_type: "reference"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-0050"
    group: "计算环境与可复现"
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
      repo: "https://skills.cn-wlcb.ufileos.com/skill-system-storage/plugins/codar-science-core/0.3.6/package.tar.gz"
      commit: "325fcc14ecd75fe78c271b1cd6e59b0284e4c2f0bc6e79829619a90eccd9d797"
      kind: soma-import
    references: []
  source:
    package: "00 通用科研与数据服务"
    sourceId: "data-privacy-deidentification"
    legacyId: "codar-science-core-skill-8ea27ececb8a"
---

# 科研数据隐私与脱敏

> Soma 云市场技能 · SOMA-SK-0050 · 计算环境与可复现

## 先列数据去向

找出原始文件、派生表、图片元数据、日志、缓存、演示文件、测试夹具和版本历史分别包含什么，谁会拿到，保留多久。仅删除姓名并不等于匿名。

直接标识符应移除或受控替换；日期、地点、罕见病、家系和小群体属性属于准标识符，需要结合共享场景评估。原始基因型和派生祖源具有长期再识别风险，默认按敏感数据处理。

## 仓库红线

- 不随代码、文档、演示或测试打包具名真人基因型、祖源或可回推身份的数据。
- 需要演示 IBS、祖源或隐私流程时，只使用明确生成的合成数据。
- 用户运行时提供的数据要说明授权、保存期限、派生文件、日志和删除办法，默认不长期保存。

完成后再次扫描工作树和将要提交的差异，确认直接标识符、原始敏感文件及其副本均已处理。交付敏感字段清单、采取的措施、残余风险和仍需数据负责人决定的事项。
