#!/usr/bin/env Rscript
# Draw a forest plot from the RDS produced by metafor.R.

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/metafor_forest.R --fit <meta.rds> --out <forest.png>\n",
    "  --title <text>   Optional plot title\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}
known <- c("--fit", "--out", "--title", "--help", "-h")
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

fit_path <- arg_value("--fit", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
title_text <- arg_value("--title", default = "Random-effects meta-analysis")

if (!file.exists(fit_path)) stop(sprintf("Fit file not found: %s", fit_path), call. = FALSE)
saved <- readRDS(fit_path)
if (!is.list(saved) || is.null(saved$fit) || is.null(saved$result) || is.null(saved$data)) {
  stop("The RDS must be produced by scripts/metafor.R.", call. = FALSE)
}
result <- saved$result
data <- saved$data
k <- nrow(data)
if (k < 2L) stop("At least two studies are required.", call. = FALSE)

lo <- min(c(result$ci_lb, result$ci_ub, data$yi - 1.96 * sqrt(data$vi)))
hi <- max(c(result$ci_lb, result$ci_ub, data$yi + 1.96 * sqrt(data$vi)))
pad <- max((hi - lo) * 0.08, 0.05)
y <- rev(seq_len(k))
weight_pct <- if (!is.null(result$studies$weight_pct)) result$studies$weight_pct else rep(1, k)
cex_point <- 0.6 + 1.4 * weight_pct / max(weight_pct)

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
grDevices::png(out_path, width = 1800, height = max(700, 240 + 95 * k), res = 180)
on.exit(grDevices::dev.off(), add = TRUE)

graphics::par(mar = c(5, 15, 4, 3))
graphics::plot.new()
graphics::plot.window(xlim = c(lo - pad, hi + pad), ylim = c(-0.8, k + 0.9))
graphics::abline(v = 0, lty = 2, col = "grey55")
graphics::segments(data$yi - 1.96 * sqrt(data$vi), y,
                   data$yi + 1.96 * sqrt(data$vi), y, col = "grey35", lwd = 1.4)
graphics::points(data$yi, y, pch = 15, cex = cex_point, col = "#2c7fb8")
graphics::axis(1, cex.axis = 0.85)
graphics::axis(2, at = y, labels = data$study, las = 1, cex.axis = 0.8)
graphics::box(bty = "l")

dy <- 0.32
graphics::polygon(c(result$ci_lb, result$estimate, result$ci_ub, result$estimate),
                  c(-dy, 0, dy, 0), col = "#d95f0e", border = "#b34700")
graphics::text(result$estimate, 0.55, sprintf("Pooled %.3f", result$estimate), cex = 0.8)

graphics::title(
  main = title_text,
  sub = sprintf("k=%d, I2=%.1f%%, tau2=%.4f, 95%% CI %.3f to %.3f",
                result$k, result$I2, result$tau2, result$ci_lb, result$ci_ub),
  cex.main = 1.05, cex.sub = 0.85
)
invisible(out_path)