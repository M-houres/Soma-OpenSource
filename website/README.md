# Soma 官网

生成：

```powershell
npm run website:sync-cases
node website/scripts/build-site.mjs
```

本地验收：

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory website
node website/scripts/verify-site.mjs --base-url=http://127.0.0.1:4173
node website/scripts/verify-catalog-truth.mjs
node website/scripts/verify-visual-contract.mjs
```

数据来自产品源码、云端技能目录、科研数据源目录、接入通道、案例包和发布账本。案例数据保留在仓库中，但 GA 默认不生成案例页、案例卡片或 sitemap 条目；只有显式设置 `SOMA_CASE_STORE_PUBLIC=true` 才会重新上架。不要手工修改生成后的 HTML，也不要把 `scripts/`、`data/`、`README.md`、安装包或旧资源上传到生产目录。

- 规范技能目录：1072
- 用户可选技能：1068
- Soma 技能库：590
- 预装技能：25（21 可见 + 4 运行环境内部）
- Soma 技能库可安装：565
- Soma 云市场导入技能：482
- 可安装总量：1047
- 技能研究方向：37
- 官网完整技能详情与下载包：1072
- 本次新生成技能包：138
- 科研数据来源：248
- 数据接入通道：37
- 研究方向：7
- 案例商店：隐藏（GA 默认）
- 产品版本：4.6.20
- 发布资格：false
- LLM 索引：llms.txt

口径说明：安装包只带必须的预装集；官网为 1072 项技能提供独立说明页和可下载安装包。数据连接的来源数量与接入通道数量不是同一层级，页面和文案不得混用。
