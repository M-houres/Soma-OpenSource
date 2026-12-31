#!/usr/bin/env Rscript
# Fit a random-effects meta-analysis and persist reproducible evidence.
# The input effect must already be on the analysis scale; for OR/RR/HR use log().

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/metafor.R --data <studies.csv> --out <meta.rds|meta.json|meta.csv>\n",
    "  --measure <label>     Effect measure label (default: GENERIC)\n",
    "  --method <method>     REML, ML, DL, HE, SJ, HS, EB, PM, GENQ, or FE (default: REML)\n",
    "  --subgroup <column>   Fit one model per subgroup and test the moderator\n",
    "  --moderator <column>  Fit a meta-regression moderator\n",
    "  --leave-one-out       Add leave-one-out sensitivity results\n",
    "Input columns: study (optional), yi, and vi OR se OR ci_lb + ci_ub.\n",
    "For ratio measures (OR/RR/HR), yi must already be log-transformed.\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}

known <- c("--data", "--out", "--measure", "--method", "--subgroup", "--moderator",
           "--leave-one-out", "--help", "-h")
unknown <- setdiff(args[startsWith(args, "-")], known)
if (length(unknown) > 0L) {
  stop(sprintf("Unknown argument(s): %s\n%s", paste(unknown, collapse = ", "),
               paste(capture.output(usage()), collapse = "\n")), call. = FALSE)
}

arg_value <- function(flag, required = FALSE, default = NULL) {
  i <- match(flag, args)
  if (is.na(i)) {
    if (required) {
      stop(sprintf("Missing required argument %s.\n%s", flag,
                   paste(capture.output(usage()), collapse = "\n")), call. = FALSE)
    }
    return(default)
  }
  if (i == length(args) || startsWith(args[[i + 1L]], "--")) {
    stop(sprintf("Argument %s needs a value.", flag), call. = FALSE)
  }
  args[[i + 1L]]
}

has_flag <- function(flag) flag %in% args
normalise_names <- function(x) gsub("[^a-z0-9]+", "_", tolower(trimws(x)))
pick_column <- function(candidates, available) {
  hit <- intersect(candidates, available)
  if (length(hit) == 0L) NULL else hit[[1L]]
}
require_package <- function(package) {
  if (!requireNamespace(package, quietly = TRUE)) {
    stop(sprintf("Package '%s' is required. Install it in the managed R environment.", package),
         call. = FALSE)
  }
}

data_path <- arg_value("--data", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
measure <- arg_value("--measure", default = "GENERIC")
method <- arg_value("--method", default = "REML")
subgroup_col <- arg_value("--subgroup")
moderator_col <- arg_value("--moderator")
want_leave_one_out <- has_flag("--leave-one-out")

if (!file.exists(data_path)) stop(sprintf("Input file not found: %s", data_path), call. = FALSE)
require_package("metafor")
require_package("jsonlite")

raw <- utils::read.csv(data_path, stringsAsFactors = FALSE, check.names = FALSE)
if (nrow(raw) < 2L) stop("At least two studies are required.", call. = FALSE)
names(raw) <- normalise_names(names(raw))

study_col <- pick_column(c("study", "study_id", "id", "label"), names(raw))
y_col <- pick_column(c("yi", "effect", "estimate", "log_effect", "log_or", "log_rr", "log_hr"), names(raw))
vi_col <- pick_column(c("vi", "variance", "var"), names(raw))
se_col <- pick_column(c("se", "std_error", "stderr", "standard_error"), names(raw))
lo_col <- pick_column(c("ci_lb", "ci_low", "lower", "lcl"), names(raw))
hi_col <- pick_column(c("ci_ub", "ci_high", "upper", "ucl"), names(raw))

if (is.null(y_col)) stop("No effect column found (yi/effect/estimate).", call. = FALSE)
if (is.null(vi_col) && is.null(se_col) && (is.null(lo_col) || is.null(hi_col))) {
  stop("No variance found: provide vi, se, or ci_lb + ci_ub.", call. = FALSE)
}

data <- data.frame(
  study = if (is.null(study_col)) sprintf("Study %d", seq_len(nrow(raw))) else as.character(raw[[study_col]]),
  yi = suppressWarnings(as.numeric(raw[[y_col]])),
  stringsAsFactors = FALSE
)
if (!is.null(vi_col)) {
  data$vi <- suppressWarnings(as.numeric(raw[[vi_col]]))
} else if (!is.null(se_col)) {
  data$vi <- suppressWarnings(as.numeric(raw[[se_col]]))^2
} else {
  lo <- suppressWarnings(as.numeric(raw[[lo_col]]))
  hi <- suppressWarnings(as.numeric(raw[[hi_col]]))
  data$vi <- ((hi - lo) / (2 * 1.959963984540054))^2
}

bad <- !is.finite(data$yi) | !is.finite(data$vi) | data$vi <= 0
if (any(bad)) {
  stop(sprintf("Invalid effect or variance for: %s", paste(data$study[bad], collapse = ", ")),
       call. = FALSE)
}
if (anyDuplicated(data$study)) stop("Study labels must be unique.", call. = FALSE)

valid_methods <- c("REML", "ML", "DL", "HE", "SJ", "HS", "EB", "PM", "GENQ", "FE")
method <- toupper(method)
if (!method %in% valid_methods) {
  stop(sprintf("Unsupported method '%s'. Use one of: %s", method,
               paste(valid_methods, collapse = ", ")), call. = FALSE)
}

fit_warnings <- character()
fit <- withCallingHandlers(
  metafor::rma(yi = data$yi, vi = data$vi, method = method, slab = data$study),
  warning = function(w) {
    fit_warnings <<- c(fit_warnings, conditionMessage(w))
    invokeRestart("muffleWarning")
  }
)

prediction <- stats::predict(fit)
weight_pct <- 100 * as.numeric(stats::weights(fit)) / sum(as.numeric(stats::weights(fit)))
study_table <- data.frame(
  study = data$study,
  yi = data$yi,
  vi = data$vi,
  se = sqrt(data$vi),
  weight_pct = weight_pct,
  stringsAsFactors = FALSE
)

subgroup_results <- NULL
moderator_results <- NULL
mod_columns <- character()
mod_data <- data.frame(row.names = seq_len(nrow(data)))
if (!is.null(subgroup_col)) {
  subgroup_col <- normalise_names(subgroup_col)
  if (!subgroup_col %in% names(raw)) stop(sprintf("Subgroup column not found: %s", subgroup_col), call. = FALSE)
  groups <- factor(as.character(raw[[subgroup_col]]))
  if (nlevels(groups) < 2L) stop("Subgroup column must have at least two levels.", call. = FALSE)
  mod_data$subgroup <- groups
  mod_columns <- c(mod_columns, "subgroup")
  subgroup_results <- lapply(levels(groups), function(level) {
    idx <- which(groups == level)
    if (length(idx) < 2L) {
      return(list(subgroup = level, k = length(idx), error = "fewer than two studies"))
    }
    model <- metafor::rma(yi = data$yi[idx], vi = data$vi[idx], method = method,
                          slab = data$study[idx])
    list(
      subgroup = level,
      k = as.integer(model$k),
      estimate = as.numeric(model$b[1L]),
      se = as.numeric(model$se[1L]),
      ci_lb = as.numeric(model$ci.lb[1L]),
      ci_ub = as.numeric(model$ci.ub[1L]),
      tau2 = as.numeric(model$tau2),
      I2 = as.numeric(model$I2),
      pval = as.numeric(model$pval[1L])
    )
  })
}
if (!is.null(moderator_col)) {
  moderator_col <- normalise_names(moderator_col)
  if (!moderator_col %in% names(raw)) stop(sprintf("Moderator column not found: %s", moderator_col), call. = FALSE)
  moderator <- raw[[moderator_col]]
  if (!is.numeric(moderator)) moderator <- factor(as.character(moderator))
  if (length(unique(moderator)) < 2L) stop("Moderator must vary across studies.", call. = FALSE)
  mod_data$moderator <- moderator
  mod_columns <- c(mod_columns, "moderator")
}
if (length(mod_columns) > 0L) {
  formula_text <- paste("~", paste(mod_columns, collapse = " + "))
  moderator_model <- tryCatch(
    metafor::rma(yi = data$yi, vi = data$vi, method = method, mods = stats::as.formula(formula_text), data = mod_data),
    error = function(e) e
  )
  moderator_results <- if (inherits(moderator_model, "error")) {
    list(error = conditionMessage(moderator_model))
  } else {
    list(
      formula = formula_text,
      QM = as.numeric(moderator_model$QM),
      QMp = as.numeric(moderator_model$QMp),
      R2 = as.numeric(moderator_model$R2),
      coefficients = as.data.frame(moderator_model$b)
    )
  }
}

leave_one_out <- NULL
if (want_leave_one_out) {
  loo <- as.data.frame(metafor::leave1out(fit))
  loo$study <- data$study[seq_len(nrow(loo))]
  leave_one_out <- loo
}

result <- list(
  schemaVersion = 1L,
  skill = "metafor-r",
  generatedAt = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  measure = measure,
  method = method,
  k = as.integer(fit$k),
  estimate = as.numeric(fit$b[1L]),
  se = as.numeric(fit$se[1L]),
  zval = as.numeric(fit$zval[1L]),
  pval = as.numeric(fit$pval[1L]),
  ci_lb = as.numeric(fit$ci.lb[1L]),
  ci_ub = as.numeric(fit$ci.ub[1L]),
  tau2 = as.numeric(fit$tau2),
  I2 = as.numeric(fit$I2),
  H2 = as.numeric(fit$H2),
  QE = as.numeric(fit$QE),
  QEp = as.numeric(fit$QEp),
  prediction = list(lb = as.numeric(prediction$pi.lb[1L]),
                    ub = as.numeric(prediction$pi.ub[1L])),
  studies = study_table,
  subgroup = subgroup_results,
  moderator = moderator_results,
  leaveOneOut = leave_one_out,
  warnings = if (length(fit_warnings) == 0L) NULL else fit_warnings
)

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
base <- sub("\\.(json|csv|rds)$", "", out_path, ignore.case = TRUE)
json_path <- if (grepl("\\.json$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".json")
csv_path <- if (grepl("\\.csv$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".csv")
rds_path <- if (grepl("\\.rds$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".rds")

jsonlite::write_json(result, json_path, auto_unbox = TRUE, pretty = TRUE, digits = NA,
                     null = "null")
utils::write.csv(study_table, csv_path, row.names = FALSE)
saveRDS(list(fit = fit, result = result, data = data), rds_path)

cat(sprintf("metafor: k=%d estimate=%.6f (95%% CI %.6f to %.6f), tau2=%.6f, I2=%.2f%%\n",
            result$k, result$estimate, result$ci_lb, result$ci_ub, result$tau2, result$I2))
cat(sprintf("Wrote %s, %s, %s\n", json_path, csv_path, rds_path))