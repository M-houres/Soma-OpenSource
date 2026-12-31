# 数据说明

## 来源与版本

| 数据集 | 版本 | 文件 | 字节 | SHA-256 |
| --- | --- | --- | ---: | --- |
| UniProtKB P00533 | entry 301 / sequence 2 | `P00533.json` | 418,611 | `90c459656751eac791efc2f369f49145d38cc949f5b41bf628180ac0a6874b02` |
| RCSB PDB 1IVO | 2026-10-22 snapshot | `1IVO.pdb` | 815,346 | `379b94ebbbb3c0653c85edc13bd2d9dddda5c553e95e7558560f5153c89c6e2f` |
| RCSB PDB 1M14 | 2026-10-22 snapshot | `1M14.pdb` | 239,031 | `26e921115bb8a9c4b424388b92cbcbe0015abf7a10279c10ae0686e5e16d8f0a` |
| RCSB PDB 3GOP | 2026-10-22 snapshot | `3GOP.pdb` | 235,467 | `94453578f41826c190aa841dc2851679b354138e83369aa2924b55e5d714880d` |
| AlphaFold API | AF-P00533-F1 model v6 | `alphafold-P00533.json` | 12,049 | `6f0b5ba320021a23fe02e1f93bd92dfd4ce0871cdc91240fac8f5ce508ca8226` |
| AlphaFold model | AF-P00533-F1 model v6 | `AF-P00533-F1-model_v6.pdb` | 772,334 | `8b381730ae157a75f2fbc78043aff7b9e605a30420dfe749a56cd61f12125cb9` |

`data/source-lock.json` 是运行时唯一哈希源；`data/manifest.yaml` 同时声明来源版本、许可和下载契约。原始文件不随案例包分发。

## 结构映射

PDB 文件的残基编号不一定等于 UniProt 编号。注释步骤读取 PDB `DBREF`，按 `PDB 编号 -> UniProt 编号` 的偏移映射 CA 残基，并用 UniProt 序列核对三字母残基。不能直接拿 PDB 编号充当 UniProt 位置。

## 运行与缓存

```powershell
node data/fetch.mjs
```

脚本将文件写入 `data/cache/`。缓存已存在时也会重新核对大小和 SHA-256；任何不符都会停止。

## 许可与归属

- UniProt：CC BY 4.0，商业复用允许，需保留 UniProt 归属与许可声明。
- PDB archive data：CC0 1.0，不强制署名，但本案例仍引用原始结构作者与 RCSB PDB。
- AlphaFold DB：CC BY 4.0，官方页面说明 academic and commercial use，需保留 AlphaFold DB/EMBL-EBI 归属。

本案例不构成法律意见。若下游产品改变数据用途，仍需重新核对来源条款和署名要求。
