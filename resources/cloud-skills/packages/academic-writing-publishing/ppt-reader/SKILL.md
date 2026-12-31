---
name: "PPT 阅读器"
displayName: "PPT 阅读器"
description: "读取本地 PowerPoint 演示文稿，提取幻灯片文字、表格和演讲者备注，并在可用时渲染页面进行检查。"
license: "Apache-2.0"
tool_type: "mixed"
metadata:
  version: "1.0.0"
  last-reviewed: "2026-11-15"
  skill-author: Soma
  soma:
    catalog-number: "SOMA-SK-1051"
    group: "学术写作与投稿"
    phase: "qc"
    runtime: "python"
    os: ["windows", "macos", "linux"]
    gpu: false
    dependencies: ["see SKILL.md setup"]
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
    sourceId: "ppt-reader"
---

# PPT 阅读器

> Soma 云市场技能 · SOMA-SK-1051 · 学术写作与投稿

Use this skill for presentation-reading requests. A PPTX/POTX is an OOXML ZIP package.

## Default text workflow

Use MarkItDown by default. It is a Python package, so install it automatically when it is missing; do not ask the user to install it manually.

Resolve `PYTHON` in this order: `$CODAR_PYTHON`, then `python3`, then `python`. Keep the package in this skill's private `.venv`, never in the user's system Python:

```bash
PYTHON="${CODAR_PYTHON:-python3}"
if [ ! -x "$SKILL_DIR/.venv/bin/markitdown" ]; then
  "$PYTHON" -m venv "$SKILL_DIR/.venv"
  "$SKILL_DIR/.venv/bin/python" -m pip install --disable-pip-version-check "markitdown[pptx]"
fi
"$SKILL_DIR/.venv/bin/markitdown" presentation.pptx
```

Use the extracted Markdown to answer questions, and retain slide-number markers when they are present. If the MarkItDown download or conversion fails, continue with the bundled standard-library fallback instead of failing the request:

```bash
"${CODAR_PYTHON:-python3}" "$SKILL_DIR/scripts/read_pptx.py" presentation.pptx
```

The fallback extracts ordered slide text, table cells, and speaker notes without non-standard Python packages. It does not understand pictures, charts, SmartArt, or visual layout.

## Visual workflow

Check first:

```bash
command -v soffice
command -v pdftoppm
```

Only if both commands exist, render for visual inspection:

```bash
soffice --headless --convert-to pdf --outdir ./pptx-render presentation.pptx
pdftoppm -png -r 144 ./pptx-render/presentation.pdf ./pptx-render/slide
```

If either command is absent, clearly state that text was extracted but visual inspection was skipped. Do not require LibreOffice or Poppler for ordinary text questions.

## Limits

- `.ppt` is the legacy binary format; ask for a `.pptx` export.
- Do not claim that a chart, screenshot, or diagram says something based only on text extraction. Render slides first when visual evidence matters.
