#!/usr/bin/env Rscript
# Render a GRADE Summary of Findings table from grade.R output.

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/sof_table.R --grade <grade.csv> --out <sof.html|sof.csv|sof.docx>\n",
    "  --format <html|csv|docx>   Optional; inferred from the output extension\n",
    "  --title <text>             Optional table title\n",
    "DOCX output requires the optional 'officer' package.\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}
known <- c("--grade", "--out", "--format", "--title", "--help", "-h")
unknown <- setdiff(args[startsWith(args, "-")], known)
if (length(unknown) > 0L) stop(sprintf("Unknown argument(s): %s", paste(unknown, collapse = ", ")),
                               call. = FALSE)
arg_value <- function(flag, required = FALSE, default = NULL) {
  i <- match(flag, args)
  if (is.na(i)) {
    if (required) stop(sprintf("Missing required argument %s.", flag), call. = FALSE)
    return(default)
  }
  if (i == length(args) || startsWith(args[[i + 1L]], "--")) {
    stop(sprintf("Argument %s needs a value.", flag), call. = FALSE)
  }
  args[[i + 1L]]
}

grade_path <- arg_value("--grade", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
format <- arg_value("--format")
title_text <- arg_value("--title", default = "GRADE Summary of Findings")
if (!file.exists(grade_path)) stop(sprintf("Grade file not found: %s", grade_path), call. = FALSE)
if (is.null(format)) {
  extension <- tolower(tools::file_ext(out_path))
  format <- if (extension %in% c("html", "htm")) "html" else if (extension == "csv") "csv" else if (extension == "docx") "docx" else "html"
}
format <- tolower(format)
if (!format %in% c("html", "csv", "docx")) stop("Format must be html, csv, or docx.", call. = FALSE)

table <- utils::read.csv(grade_path, stringsAsFactors = FALSE, check.names = FALSE)
if (nrow(table) == 0L) stop("Grade file has no outcomes.", call. = FALSE)

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)

if (format == "csv") {
  utils::write.csv(table, out_path, row.names = FALSE)
  cat(sprintf("Wrote %s\n", out_path))
  quit(status = 0L)
}

escape_html <- function(value) {
  value <- as.character(value)
  value <- gsub("&", "&amp;", value, fixed = TRUE)
  value <- gsub("<", "&lt;", value, fixed = TRUE)
  value <- gsub(">", "&gt;", value, fixed = TRUE)
  value <- gsub('"', "&quot;", value, fixed = TRUE)
  value
}
display_columns <- intersect(c("outcome", "studies", "effect", "ci_low", "ci_high",
                               "certainty", "downgrade_reasons", "upgrade_reasons", "note"),
                             names(table))
headers <- c(outcome = "Outcome", studies = "Studies", effect = "Effect",
             ci_low = "CI low", ci_high = "CI high", certainty = "Certainty",
             downgrade_reasons = "Downgrade reasons", upgrade_reasons = "Upgrade reasons",
             note = "Note")

if (format == "docx") {
  if (!requireNamespace("officer", quietly = TRUE)) {
    stop("DOCX output requires the optional 'officer' package. Use --format html or csv instead.",
         call. = FALSE)
  }
  document <- officer::read_docx()
  document <- officer::body_add_par(document, title_text, style = "heading 1")
  document <- officer::body_add_table(document, table[, display_columns, drop = FALSE],
                                      style = "table_template")
  print(document, target = out_path)
  cat(sprintf("Wrote %s\n", out_path))
  quit(status = 0L)
}

`%||%` <- function(a, b) if (is.null(a)) b else a
rows <- character()
for (i in seq_len(nrow(table))) {
  cells <- vapply(display_columns, function(column) {
    sprintf("<td>%s</td>", escape_html(table[[column]][[i]]))
  }, character(1))
  rows <- c(rows, sprintf("<tr>%s</tr>", paste(cells, collapse = "")))
}
header_cells <- vapply(display_columns, function(column) {
  sprintf("<th>%s</th>", escape_html(headers[[column]] %||% column))
}, character(1))
html <- c(
  "<!doctype html>",
  "<html lang=\"en\"><head><meta charset=\"utf-8\">",
  sprintf("<title>%s</title>", escape_html(title_text)),
  "<style>",
  "body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;margin:32px;color:#1f2933}",
  "h1{font-size:22px;margin:0 0 8px}",
  "p.note{color:#52606d;font-size:13px;margin:0 0 20px}",
  "table{border-collapse:collapse;width:100%;font-size:13px}",
  "th,td{border:1px solid #cbd2d9;padding:8px 10px;text-align:left;vertical-align:top}",
  "th{background:#f0f4f8;font-weight:600}",
  "tr:nth-child(even) td{background:#f8fafc}",
  "</style></head><body>",
  sprintf("<h1>%s</h1>", escape_html(title_text)),
  "<p class=\"note\">Certainty is a GRADE judgement. Keep the reasons, the effect estimate, and the second-reviewer sign-off with the table.</p>",
  "<table>",
  sprintf("<thead><tr>%s</tr></thead>", paste(header_cells, collapse = "")),
  "<tbody>",
  rows,
  "</tbody></table></body></html>"
)
writeLines(html, out_path, useBytes = TRUE)
cat(sprintf("Wrote %s\n", out_path))