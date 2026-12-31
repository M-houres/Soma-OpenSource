# Soma 4.6.12

- 优化公共数据库查询与下载稳定性：为 ChEMBL、cBioPortal、PubMed/Europe PMC、BioMart、UniProt、OpenAlex 等慢接口设置更合理的分阶段超时与总预算，并在剩余预算允许时对超时的只读请求进行一次受控重试。
- 新增 2 分钟进程内公共查询缓存，重复的只读请求直接复用结果；带凭证、敏感查询参数、`no-store` 响应和状态轮询请求不会被缓存。
- ChEMBL 固定偏移分页与大批量关联查询改为有界并发，cBioPortal 多研究频率查询、PubMed 全文/ID 转换和 OpenAlex 参考文献补全改为受控并发执行，同时保持结果顺序与一致性回退。
- 连接器超时错误现在明确区分等待响应头和读取响应体阶段，便于判断上游延迟发生的环节。

## 已知限制

- Windows 安装包仍未进行 Authenticode 代码签名，Windows 可能显示未知发布者。
