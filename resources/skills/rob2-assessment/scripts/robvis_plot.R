#!/usr/bin/env Rscript
# Draw a RoB 2 traffic-light plot from rob2.R outputs using base R graphics.

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/robvis_plot.R --input <rob2.csv> --out <rob2.png>\n",
    "  --domains <rob2.domains.csv>   Optional; defaults to <base>.domains.csv\n",
    "  --title <text>                 Optional plot title\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}
known <- c("--input", "--domains", "--out", "--title", "--help", "-h")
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

input_path <- arg_value("--input", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
domains_path <- arg_value("--domains")
title_text <- arg_value("--title", default = "RoB 2 traffic-light plot")
if (!file.exists(input_path)) stop(sprintf("Summary file not found: %s", input_path), call. = FALSE)
if (is.null(domains_path)) {
  base <- sub("\\.(csv)$", "", input_path, ignore.case = TRUE)
  domains_path <- paste0(base, ".domains.csv")
}
if (!file.exists(domains_path)) stop(sprintf("Domains file not found: %s", domains_path), call. = FALSE)

summary_table <- utils::read.csv(input_path, stringsAsFactors = FALSE, check.names = FALSE)
domains_table <- utils::read.csv(domains_path, stringsAsFactors = FALSE, check.names = FALSE)
if (nrow(summary_table) == 0L) stop("Summary file has no studies.", call. = FALSE)
required <- c("study", "overall")
missing <- setdiff(required, names(summary_table))
if (length(missing) > 0L) stop(sprintf("Summary file is missing: %s", paste(missing, collapse = ", ")),
                               call. = FALSE)

columns <- c("randomization", "deviations", "missing", "measurement", "selection", "overall")
studies <- unique(summary_table$study)
matrix_values <- matrix("not assessed", nrow = length(studies), ncol = length(columns),
                        dimnames = list(studies, columns))
for (i in seq_len(nrow(domains_table))) {
  study <- as.character(domains_table$study[[i]])
  domain <- as.character(domains_table$domain[[i]])
  judgement <- as.character(domains_table$judgement[[i]])
  if (study %in% rownames(matrix_values) && domain %in% columns) {
    matrix_values[study, domain] <- judgement
  }
}
for (i in seq_len(nrow(summary_table))) {
  study <- as.character(summary_table$study[[i]])
  matrix_values[study, "overall"] <- as.character(summary_table$overall[[i]])
}

palette <- c("low" = "#2ca25f", "some concerns" = "#fec44f", "high" = "#de2d26",
             "not assessed" = "#bdbdbd")
colours <- matrix(palette[matrix_values], nrow = nrow(matrix_values),
                  ncol = ncol(matrix_values), dimnames = dimnames(matrix_values))
colours[is.na(colours)] <- palette[["not assessed"]]

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
height <- max(700, 260 + 60 * length(studies))
grDevices::png(out_path, width = 1800, height = height, res = 180)
on.exit(grDevices::dev.off(), add = TRUE)

graphics::par(mar = c(6, 14, 9, 3))
y <- rev(seq_along(studies)) * 1.25
graphics::plot.new()
graphics::plot.window(xlim = c(0.5, length(columns) + 0.5), ylim = c(-0.9, length(studies) * 1.25 + 0.7))
for (i in seq_along(studies)) {
  for (j in seq_along(columns)) {
    graphics::rect(j - 0.42, y[[i]] - 0.42, j + 0.42, y[[i]] + 0.42,
                   col = colours[i, j], border = "white", lwd = 1.5)
  }
}
graphics::axis(2, at = y, labels = studies, las = 1, cex.axis = 0.78, tick = FALSE)
short_labels <- c("Rand", "Dev", "Miss", "Meas", "Sel", "Overall")
graphics::axis(3, at = seq_along(columns), labels = short_labels, las = 2, cex.axis = 0.8,
               tick = FALSE, line = 0.4)
graphics::title(main = title_text, cex.main = 1.0, line = 7)
graphics::legend("bottom", horiz = TRUE, bty = "n", cex = 0.78,
                 fill = palette, border = "white",
                 legend = c("Low", "Some concerns", "High", "Not assessed"))
invisible(out_path)