#!/usr/bin/env python3
"""PDF 逐页覆盖台账与抽取结果校验。

子命令：
  ledger  为一个或多个 PDF 生成逐页台账 JSON（文本长度、疑似扫描页、图像与图表题注数、加密/损坏限制）。
  check   校验抽取结果：schema 已声明、每条记录有页码且在台账范围内、页块不重叠、
          记录落在已声明页块内、未读页均有跳过原因，并按 schema 键去重。

退出码：0 通过；1 校验未通过；2 输入或环境错误。输出文件已存在时拒绝覆盖，除非 --overwrite。
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

TOOL_VERSION = "1.0.0"
# 低于该可抽取字符数且页面有图像时判为疑似扫描页；阈值是启发式，结论需人工看页面图像确认。
SCAN_TEXT_THRESHOLD = 25
CAPTION_RE = re.compile(r"^\s*(?:Fig(?:ure)?\.?|Table|Supplementary\s+(?:Fig(?:ure)?|Table)|图|表)\s*S?\d+", re.I | re.M)
# PDF 内针对模型的指令只做标记，绝不执行。
INSTRUCTION_RE = re.compile(
    r"ignore (?:all |any )?(?:previous|prior|above) instructions|disregard (?:the )?(?:system|previous)|"
    r"you are (?:now )?(?:an? )?(?:ai|assistant|chatgpt|claude)|system prompt|"
    r"忽略(?:之前|以上|上述|前面)的?(?:所有)?(?:指令|指示|要求)|你现在是|系统提示词",
    re.I,
)


class InputError(Exception):
    """输入不符合契约。"""


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_json(path: Path, value: object, overwrite: bool) -> None:
    if path.exists() and not overwrite:
        raise InputError(f"输出文件已存在，拒绝覆盖（需要时加 --overwrite）：{path}")
    if not path.parent.is_dir():
        raise InputError(f"输出目录不存在：{path.parent}")
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def library_versions() -> dict[str, str]:
    versions = {"python": platform.python_version(), "tool": TOOL_VERSION}
    try:
        import pymupdf

        versions["pymupdf"] = pymupdf.VersionBind
    except ImportError:
        versions["pymupdf"] = "missing"
    try:
        import pypdf

        versions["pypdf"] = pypdf.__version__
    except ImportError:
        versions["pypdf"] = "missing"
    return versions


def ledger_with_pymupdf(path: Path) -> dict:
    import pymupdf

    record: dict = {"file": path.name, "sha256": sha256(path), "backend": "pymupdf", "limitations": []}
    try:
        doc = pymupdf.open(path)
    except Exception as exc:  # 损坏文件
        record.update(page_count=0, pages=[], limitations=[f"无法打开（可能损坏）：{exc}"], readable=False)
        return record
    with doc:
        record["page_count"] = doc.page_count
        if doc.needs_pass:
            record["readable"] = False
            record["limitations"].append("加密：需要密码，未读取任何页文本；请用户提供可读版本")
            record["pages"] = [{"page": i + 1, "status": "blocked_encrypted"} for i in range(doc.page_count)]
            return record
        record["readable"] = True
        if doc.is_encrypted:
            record["limitations"].append("文档带权限加密但可读取；转载或抽取前确认使用许可")
        pages = []
        for index, page in enumerate(doc):
            text = page.get_text("text") or ""
            chars = len(re.sub(r"\s+", "", text))
            images = len(page.get_images(full=True))
            drawings = len(page.get_drawings())
            suspected_scan = chars < SCAN_TEXT_THRESHOLD and images > 0
            entry = {
                "page": index + 1,
                "text_chars": chars,
                "image_count": images,
                "vector_drawing_count": drawings,
                "caption_count": len(CAPTION_RE.findall(text)),
                "suspected_scan": suspected_scan,
                "empty": chars == 0 and images == 0 and drawings == 0,
                "untrusted_instruction_signal": bool(INSTRUCTION_RE.search(text)),
                "status": "needs_ocr" if suspected_scan else "text_available",
            }
            pages.append(entry)
        record["pages"] = pages
        scans = [p["page"] for p in pages if p["suspected_scan"]]
        if scans:
            record["limitations"].append(f"疑似扫描页需 OCR 或看图核对：{compact_ranges(scans)}")
        flagged = [p["page"] for p in pages if p["untrusted_instruction_signal"]]
        if flagged:
            record["limitations"].append(f"页内含疑似对模型的指令文本，已按不可信数据处理：{compact_ranges(flagged)}")
    return record


def ledger_with_pypdf(path: Path) -> dict:
    from pypdf import PdfReader

    record: dict = {"file": path.name, "sha256": sha256(path), "backend": "pypdf", "limitations": []}
    try:
        reader = PdfReader(str(path))
    except Exception as exc:
        record.update(page_count=0, pages=[], limitations=[f"无法打开（可能损坏）：{exc}"], readable=False)
        return record
    if reader.is_encrypted:
        record.update(page_count=0, pages=[], readable=False)
        record["limitations"].append("加密：pypdf 未尝试解密，页数未知")
        return record
    record["readable"] = True
    record["page_count"] = len(reader.pages)
    pages = []
    for index, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        chars = len(re.sub(r"\s+", "", text))
        try:
            images = len(page.images)
        except Exception:
            images = 0
        suspected_scan = chars < SCAN_TEXT_THRESHOLD and images > 0
        pages.append({
            "page": index + 1,
            "text_chars": chars,
            "image_count": images,
            "vector_drawing_count": None,
            "caption_count": len(CAPTION_RE.findall(text)),
            "suspected_scan": suspected_scan,
            "empty": chars == 0 and images == 0,
            "untrusted_instruction_signal": bool(INSTRUCTION_RE.search(text)),
            "status": "needs_ocr" if suspected_scan else "text_available",
        })
    record["pages"] = pages
    record["limitations"].append("pypdf 后备模式不统计矢量图形，图表数可能偏低")
    return record


def compact_ranges(pages: list[int]) -> str:
    pages = sorted(set(pages))
    parts: list[str] = []
    start = prev = None
    for p in pages:
        if start is None:
            start = prev = p
        elif p == prev + 1:
            prev = p
        else:
            parts.append(f"{start}" if start == prev else f"{start}-{prev}")
            start = prev = p
    if start is not None:
        parts.append(f"{start}" if start == prev else f"{start}-{prev}")
    return ",".join(parts)


def build_ledger(paths: list[Path]) -> dict:
    try:
        import pymupdf  # noqa: F401

        backend = ledger_with_pymupdf
    except ImportError:
        try:
            import pypdf  # noqa: F401
        except ImportError as exc:
            raise InputError("缺少 PDF 解析依赖：需要 pymupdf 或 pypdf（uv sync --extra figures）") from exc
        backend = ledger_with_pypdf
    names = [p.name for p in paths]
    if len(names) != len(set(names)):
        raise InputError("多个输入 PDF 文件名相同，台账无法区分；请先改名")
    files = []
    for path in paths:
        if not path.is_file():
            raise InputError(f"PDF 不存在：{path}")
        head = path.read_bytes()[:1024]
        if b"%PDF-" not in head:
            raise InputError(f"不是 PDF 文件（缺少 %PDF- 文件头）：{path}")
        files.append(backend(path))
    return {
        "kind": "pdf_coverage_ledger",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "versions": library_versions(),
        "parameters": {"scan_text_threshold": SCAN_TEXT_THRESHOLD},
        "files": files,
    }


def page_list(record: dict) -> list:
    if "page" in record and "pages" in record:
        return ["conflict"]
    if "page" in record:
        return [record["page"]]
    if "pages" in record and isinstance(record["pages"], list):
        return list(record["pages"])
    return []


def check_extraction(ledger: dict, extraction: dict) -> dict:
    errors: list[str] = []
    warnings: list[str] = []
    if ledger.get("kind") != "pdf_coverage_ledger":
        raise InputError("台账文件不是本脚本生成的 pdf_coverage_ledger")
    counts = {f["file"]: int(f.get("page_count", 0)) for f in ledger.get("files", [])}
    readable = {f["file"]: bool(f.get("readable")) for f in ledger.get("files", [])}
    schema = extraction.get("schema")
    if not isinstance(schema, dict) or not isinstance(schema.get("fields"), list) or not schema["fields"]:
        errors.append("缺少 schema.fields：穷尽抽取前必须先定字段")
        schema = {"fields": [], "key": []}
    fields = [str(f) for f in schema.get("fields", [])]
    key = [str(k) for k in schema.get("key", [])] or fields
    missing_key = [k for k in key if k not in fields]
    if missing_key:
        errors.append(f"schema.key 含未声明字段：{missing_key}")

    chunks = extraction.get("chunks", [])
    if not isinstance(chunks, list):
        raise InputError("chunks 必须是数组")
    covered: dict[str, set[int]] = {}
    for i, chunk in enumerate(chunks):
        name = chunk.get("file")
        span = chunk.get("pages")
        if name not in counts:
            errors.append(f"页块 {i} 指向台账外文件：{name}")
            continue
        if not (isinstance(span, list) and len(span) == 2 and all(isinstance(x, int) for x in span) and 1 <= span[0] <= span[1] <= counts[name]):
            errors.append(f"页块 {i} 页范围无效或超出 {name} 的 {counts[name]} 页：{span}")
            continue
        pages = set(range(span[0], span[1] + 1))
        overlap = covered.setdefault(name, set()) & pages
        if overlap:
            errors.append(f"页块重叠：{name} 第 {compact_ranges(sorted(overlap))} 页被多个页块处理")
        covered[name] |= pages

    skipped: dict[str, set[int]] = {}
    for item in extraction.get("skipped", []):
        name = item.get("file")
        reason = str(item.get("reason", "")).strip()
        if not reason:
            errors.append(f"跳过页缺少原因：{item}")
        for p in item.get("pages", []):
            if name in counts and isinstance(p, int) and 1 <= p <= counts[name]:
                skipped.setdefault(name, set()).add(p)
            else:
                errors.append(f"跳过页不在台账范围：{name} 第 {p} 页")

    for name, count in counts.items():
        if not readable[name]:
            warnings.append(f"{name} 不可读取，结论不能覆盖该文件")
            continue
        unaccounted = set(range(1, count + 1)) - covered.get(name, set()) - skipped.get(name, set())
        if unaccounted:
            errors.append(f"{name} 第 {compact_ranges(sorted(unaccounted))} 页既未处理也未声明跳过原因")

    records = extraction.get("records", [])
    if not isinstance(records, list):
        raise InputError("records 必须是数组")
    seen: dict[tuple, int] = {}
    seen_index: dict[tuple, int] = {}
    deduplicated = []
    duplicates = []
    for i, rec in enumerate(records):
        name = rec.get("file")
        pages = page_list(rec)
        if name not in counts:
            errors.append(f"记录 {i} 缺少 file 或文件不在台账中：{name}")
            continue
        if pages == ["conflict"]:
            errors.append(f"记录 {i} 同时给了 page 和 pages，只能用其一")
            continue
        if not pages:
            errors.append(f"记录 {i} 没有页码：每条结论必须附页码")
            continue
        bad = [p for p in pages if not isinstance(p, int) or isinstance(p, bool) or not 1 <= p <= counts[name]]
        if bad:
            errors.append(f"记录 {i} 页码超出 {name} 的 1-{counts[name]} 页：{bad}")
            continue
        outside = [p for p in pages if p not in covered.get(name, set())]
        if outside:
            errors.append(f"记录 {i} 引用的第 {outside} 页不在任何已处理页块内")
        absent = [f for f in fields if f not in rec]
        if absent:
            errors.append(f"记录 {i} 缺少 schema 字段：{absent}（无值时写 null 并说明）")
        identity = (name,) + tuple(json.dumps(rec.get(k), ensure_ascii=False, sort_keys=True) for k in key)
        if identity in seen:
            duplicates.append({"record": i, "duplicate_of": seen[identity]})
            first = deduplicated[seen_index[identity]]
            first["pages_merged"] = sorted(set(first.get("pages_merged", page_list(first))) | set(pages))
            continue
        seen[identity] = i
        seen_index[identity] = len(deduplicated)
        deduplicated.append(dict(rec))

    return {
        "kind": "pdf_extraction_check",
        "status": "pass" if not errors else "fail",
        "errors": errors,
        "warnings": warnings,
        "duplicates": duplicates,
        "record_count": len(records),
        "deduplicated_count": len(deduplicated),
        "deduplicated_records": deduplicated,
        "coverage": {name: compact_ranges(sorted(covered.get(name, set()))) for name in counts},
        "versions": library_versions(),
    }



def load_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise InputError(f"无法读取 JSON：{path}：{exc}") from exc
    if not isinstance(value, dict):
        raise InputError(f"JSON 顶层必须是对象：{path}")
    return value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="PDF 逐页覆盖台账与抽取结果校验")
    sub = parser.add_subparsers(dest="command", required=True)
    led = sub.add_parser("ledger", help="生成逐页台账")
    led.add_argument("pdf", nargs="+", type=Path)
    led.add_argument("--out", type=Path, required=True)
    led.add_argument("--overwrite", action="store_true")
    chk = sub.add_parser("check", help="校验抽取结果")
    chk.add_argument("extraction", type=Path)
    chk.add_argument("--ledger", type=Path, required=True)
    chk.add_argument("--out", type=Path, required=True)
    chk.add_argument("--overwrite", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.command == "ledger":
            result = build_ledger(args.pdf)
            write_json(args.out, result, args.overwrite)
            print(f"台账已写出：{args.out}（{len(result['files'])} 个文件）")
            return 0
        result = check_extraction(load_json(args.ledger), load_json(args.extraction))
        write_json(args.out, result, args.overwrite)
        for message in result["errors"]:
            print(f"错误：{message}", file=sys.stderr)
        print(f"校验{'通过' if result['status'] == 'pass' else '未通过'}：{args.out}")
        return 0 if result["status"] == "pass" else 1
    except InputError as exc:
        print(f"错误：{exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
