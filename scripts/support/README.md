# Soma 异源数据库备份与恢复

用于启动页报错 `database_history_invalid · <migrationId>`（例如
`0051_literature_reading_status`）的用户设备。该数据库来自另一套 Soma 构建，当前构建不能安全地
自动改写它的迁移历史。

这个工具**不修复未知 schema，也不删除任何用户文件**。它会：

1. 把 Soma 数据目录完整复制到一个独立备份目录，并逐个文件写入 SHA-256 清单。
2. 校验备份副本与源文件逐字节一致。
3. 校验通过后，把 `open-science.db`、`-wal`、`-shm`、`-journal` 整体移动到同目录的时间戳隔离
   文件夹。
4. 让 Soma 下次启动时创建新库。
5. 允许在关闭 Soma 后，从完整备份恢复原数据库；恢复前会把当前库再移到
   `open-science.pre-restore-*`。

## 使用前

- 完全退出 Soma，包括托盘进程。
- 确认数据目录。默认自动识别 `%USERPROFILE%\.soma`、`%USERPROFILE%\.open-science`、
  `%USERPROFILE%\Open-Science`、`%USERPROFILE%\OpenScience`；识别到多个时会要求显式指定。
- 不要把本工具放进 Soma 数据目录内运行。
- 不要从 GitHub 下载；请通过支持渠道获取同一目录下的两个文件。

## 预览（不修改任何文件）

在命令提示符中运行：

```cmd
backup-and-reset-soma-database.cmd -DataRoot "%USERPROFILE%\.soma"
```

不带 `-Apply` 时只打印计划。输出会列出数据目录、完整备份路径、隔离路径和文件总量。

## 执行

```cmd
backup-and-reset-soma-database.cmd -DataRoot "%USERPROFILE%\.soma" -Apply
```

按提示输入 `BACKUP AND RESET`。完成后重新启动 Soma；它会创建空库。

完整备份默认位于 `%USERPROFILE%\Soma-Recovery\soma-recovery-<timestamp>`，其中：

- `data/` 是数据目录的完整副本。
- `manifest.json` 记录每个文件的相对路径、大小和 SHA-256。

原数据库位于 Soma 数据目录下的 `open-science.foreign-backup-<timestamp>`，并带有
`quarantine-manifest.json`。

## 恢复原库

关闭 Soma 后运行：

```cmd
backup-and-reset-soma-database.cmd -RestoreFrom "%USERPROFILE%\Soma-Recovery\soma-recovery-<timestamp>" -Apply
```

按提示输入 `RESTORE DATABASE`。恢复前当前新库会被移动到
`open-science.pre-restore-<timestamp>`，不会删除。

恢复后应优先使用生成该数据库的原构建；如果原构建不可用，再使用能够识别该迁移历史的构建。
不要在未知 schema 上手工修改 `_open_science_migrations`。

## 退出码

- `0`：预览、完成或用户取消。
- `1`：校验、权限、进程占用或文件操作失败。失败时先查看输出中的保留路径。

## 维护者验证

```powershell
npx vitest run scripts/support/backup-and-reset-soma-database.test.ts
```
