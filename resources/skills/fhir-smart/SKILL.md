---
name: fhir-smart
description: "用 FHIR R4 资源与 SMART on FHIR 授权拉取患者、观察、用药与就诊数据，处理分页、版本与同意。"
license: Apache-2.0
compatibility: "Requires python>=3.10, fhir.resources, requests, authlib. Runs natively on Windows, macOS and Linux."
tool_type: python
metadata:
  version: "1.5"
  last-reviewed: "2026-11-14"
  skill-author: Soma
  soma:
    phase: acquire
    runtime: python
    os: [windows, macos, linux]
    gpu: false
    dependencies: ["python>=3.10", "fhir.resources", "requests", "authlib"]
    inputs: ["FHIR base URL", "SMART client 配置", "患者/队列标识"]
    outputs: ["Bundle JSON", "资源扁平表", "授权与同意记录"]
    smoke_test: "node scripts/check-soma-skill-quality.mjs --id fhir-smart"
    last_verified: "2026-11-14"
    upstream:
      repo: M-houres/Soma
      commit: 36c92688066f695cc4b17a0e4b3934c25674fd14
      kind: soma-original
    references:
      - name: "HAPI FHIR"
        url: "https://github.com/hapifhir/hapi-fhir"
        license: "Apache-2.0"
      - name: "SMART App Launch"
        url: "https://hl7.org/fhir/smart-app-launch/"
        license: "CC0-1.0"
---

# FHIR/SMART 数据接入

## 适用范围

用 FHIR R4 资源与 SMART on FHIR 授权拉取患者、观察、用药与就诊数据，处理分页、版本与同意。

本 Skill 用于研究、教学与工程验证，不替代临床诊断、处方或监管决定。

## 输入与输出

| 类型 | 内容 |
| --- | --- |
| 输入 | FHIR base URL；SMART client 配置；患者/队列标识 |
| 输出 | Bundle JSON；资源扁平表；授权与同意记录 |

## 工作流

1. 确认 FHIR 版本、资源能力声明与认证模式。
2. 用 SMART 授权拿到 scopes，记录 patient context 与 token 过期时间。
3. 按 Patient 到 Encounter 到 Observation/Condition/MedicationRequest 顺序拉取。
4. 处理 Bundle 分页与 _include，保存原始 JSON 与请求日志。
5. 把资源映射到分析表，保留 resource id 与 versionId。

## 可执行命令

```bash
python scripts/fhir_pull.py --base https://fhir.example/r4 --patient patient-001 --out bundles/
python scripts/fhir_flatten.py --bundles bundles/ --out tables/
```

命令中的 `scripts/` 是本 Skill 的工作脚本占位；首次使用先用 `--help` 确认参数，再写入项目。

## 验收检查

- 每个 Bundle 有 link.next 处理记录
- 资源版本号被保留
- 授权 scope 与拉取资源匹配

## 常见错误

- 不要把 FHIR 资源直接当 OMOP 表
- 不要忽略患者同意与数据使用限制

## 上游与许可

- HAPI FHIR: https://github.com/hapifhir/hapi-fhir (Apache-2.0)
- SMART App Launch: https://hl7.org/fhir/smart-app-launch/ (CC0-1.0)

- 本 Skill 正文由 Soma 编写，内容许可 Apache-2.0。
- 溯源绑定：M-houres/Soma@36c92688066f695cc4b17a0e4b3934c25674fd14
