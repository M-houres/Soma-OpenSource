## Soma 4.5.2

4.5.2 修复发送科研任务时，云端技能标识被品牌清洗误改、导致智能体运行时投影中断的问题。

### 修复

- 技能投影清洗不再改写 frontmatter 中的 `name`、`id`、`slug` 等标识字段。以 `codar-` 开头的云端技能（例如“代谢物介导的细胞通讯分析”）现在保持投影目录名与 `SKILL.md` 的 `name` 完全一致，不再触发 `Claude Skill projection entry must use its canonical frontmatter name` 并阻断发送。
- 技能正文和描述中的旧品牌文案仍会替换为 Soma；标识符、路径、凭据变量保持不变。
- 新增投影回归测试：任何技能投影后，目录名必须等于 frontmatter 的 `name`。

### 升级

- 覆盖安装即可，本版本没有新增桌面数据库迁移。
- 本内部版本未签名。只从 Soma 官网下载，并在安装前核对 SHA-256。
