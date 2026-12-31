#!/usr/bin/env Rscript
# Build a GRADE evidence profile from one row per outcome.
# Starting certainty: RCT = high (4), observational = low (2). Five domains downgrade;
# three upgrade domains can add certainty, capped at high.

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/grade.R --outcomes <outcomes.csv> --out <grade.csv>\n",
    "Required columns: outcome, design.\n",
    "Downgrade columns (none/serious/very serious or 0/1/2):\n",
    "  risk_of_bias, inconsistency, indirectness, imprecision, publication_bias\n",
    "Upgrade columns (0/1 or yes/no): large_effect, dose_response, opposing_confounding\n",
    "Optional: studies, effect, ci_low, ci_high, note.\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}
known <- c("--outcomes", "--out", "--help", "-h")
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

outcomes_path <- arg_value("--outcomes", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
if (!file.exists(outcomes_path)) stop(sprintf("Input file not found: %s", outcomes_path), call. = FALSE)
if (!requireNamespace("jsonlite", quietly = TRUE)) {
  stop("Package 'jsonlite' is required. Install it in the managed R environment.", call. = FALSE)
}

normalise_name <- function(x) gsub("[^a-z0-9]+", "_", tolower(trimws(x)))
pick_column <- function(candidates, available) {
  hit <- intersect(candidates, available)
  if (length(hit) == 0L) NULL else hit[[1L]]
}
read_flag <- function(value) {
  if (is.null(value) || length(value) == 0L || is.na(value)) return(FALSE)
  key <- normalise_name(as.character(value))
  key %in% c("1", "yes", "true", "y", "present")
}
read_level <- function(value, domain, row_label) {
  if (is.null(value) || length(value) == 0L || is.na(value) || trimws(as.character(value)) == "") {
    return(list(level = "none", points = 0L))
  }
  if (is.numeric(value)) {
    points <- as.integer(value)
    if (points < 0L || points > 2L) {
      stop(sprintf("Row '%s', domain '%s': numeric downgrade must be 0, 1, or 2.",
                   row_label, domain), call. = FALSE)
    }
    level <- c("none", "serious", "very serious")[[points + 1L]]
    return(list(level = level, points = points))
  }
  key <- normalise_name(as.character(value))
  key <- gsub("_", " ", key)
  key <- gsub("\\s+", " ", key)
  if (key %in% c("none", "no", "not serious", "0")) return(list(level = "none", points = 0L))
  if (key %in% c("serious", "1", "-1", "downgrade 1")) {
    return(list(level = "serious", points = 1L))
  }
  if (key %in% c("very serious", "2", "-2", "downgrade 2")) {
    return(list(level = "very serious", points = 2L))
  }
  stop(sprintf("Row '%s', domain '%s': unknown level '%s'. Use none, serious, or very serious.",
               row_label, domain, value), call. = FALSE)
}
start_score <- function(design, row_label) {
  key <- normalise_name(as.character(design))
  if (key %in% c("rct", "randomized", "randomised", "randomized_controlled_trial",
                 "randomised_controlled_trial", "experimental")) return(4L)
  if (key %in% c("observational", "cohort", "case_control", "cross_sectional",
                 "case_series", "before_after", "non_randomized", "non_randomised")) return(2L)
  stop(sprintf("Row '%s': unknown design '%s'. Use rct or observational/cohort/case-control.",
               row_label, design), call. = FALSE)
}
certainty_for <- function(score) {
  if (score >= 4L) return("high")
  if (score == 3L) return("moderate")
  if (score == 2L) return("low")
  "very low"
}

raw <- utils::read.csv(outcomes_path, stringsAsFactors = FALSE, check.names = FALSE)
if (nrow(raw) == 0L) stop("No outcomes found in input.", call. = FALSE)
names(raw) <- normalise_name(names(raw))

outcome_col <- pick_column(c("outcome", "outcome_name", "name"), names(raw))
design_col <- pick_column(c("design", "study_design"), names(raw))
if (is.null(outcome_col)) stop("Missing required column: outcome.", call. = FALSE)
if (is.null(design_col)) stop("Missing required column: design.", call. = FALSE)

downgrade_specs <- list(
  risk_of_bias = c("risk_of_bias", "rob", "bias"),
  inconsistency = c("inconsistency"),
  indirectness = c("indirectness"),
  imprecision = c("imprecision"),
  publication_bias = c("publication_bias", "publication")
)
upgrade_specs <- list(
  large_effect = c("large_effect", "large_effect_upgrade"),
  dose_response = c("dose_response", "dose_response_upgrade"),
  opposing_confounding = c("opposing_confounding", "opposing_confounding_upgrade")
)
column_for <- function(spec) pick_column(spec, names(raw))

rows <- vector("list", nrow(raw))
for (i in seq_len(nrow(raw))) {
  label <- as.character(raw[[outcome_col]][[i]])
  design <- as.character(raw[[design_col]][[i]])
  score <- start_score(design, label)
  downgrade_points <- 0L
  downgrade_reasons <- character()
  for (domain in names(downgrade_specs)) {
    column <- column_for(downgrade_specs[[domain]])
    value <- if (is.null(column)) NULL else raw[[column]][[i]]
    level <- read_level(value, domain, label)
    downgrade_points <- downgrade_points + level$points
    if (level$points > 0L) {
      downgrade_reasons <- c(downgrade_reasons,
                             sprintf("%s: %s (%+d)", domain, level$level, -level$points))
    }
  }
  upgrade_points <- 0L
  upgrade_reasons <- character()
  for (domain in names(upgrade_specs)) {
    column <- column_for(upgrade_specs[[domain]])
    value <- if (is.null(column)) NULL else raw[[column]][[i]]
    if (read_flag(value)) {
      upgrade_points <- upgrade_points + 1L
      upgrade_reasons <- c(upgrade_reasons, sprintf("%s (+1)", domain))
    }
  }
  final_score <- max(0L, min(4L, score - downgrade_points + upgrade_points))
  extra <- function(name) {
    column <- pick_column(c(name), names(raw))
    if (is.null(column)) NA else raw[[column]][[i]]
  }
  rows[[i]] <- data.frame(
    outcome = label,
    design = design,
    studies = extra("studies"),
    effect = extra("effect"),
    ci_low = extra("ci_low"),
    ci_high = extra("ci_high"),
    starting_score = score,
    downgrade_points = downgrade_points,
    upgrade_points = upgrade_points,
    final_score = final_score,
    certainty = certainty_for(final_score),
    downgrade_reasons = if (length(downgrade_reasons) == 0L) "" else paste(downgrade_reasons, collapse = "; "),
    upgrade_reasons = if (length(upgrade_reasons) == 0L) "" else paste(upgrade_reasons, collapse = "; "),
    note = if (is.null(pick_column(c("note", "comment"), names(raw)))) "" else
      as.character(raw[[pick_column(c("note", "comment"), names(raw))]][[i]]),
    stringsAsFactors = FALSE
  )
}
result <- do.call(rbind, rows)

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
base <- sub("\\.(csv|json)$", "", out_path, ignore.case = TRUE)
csv_path <- if (grepl("\\.csv$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".csv")
json_path <- if (grepl("\\.json$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".json")
utils::write.csv(result, csv_path, row.names = FALSE)
jsonlite::write_json(list(
  schemaVersion = 1L,
  skill = "grade-evidence-profile",
  generatedAt = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  outcomes = result
), json_path, auto_unbox = TRUE, pretty = TRUE, digits = NA, null = "null")

cat(sprintf("GRADE: %d outcome(s); high=%d, moderate=%d, low=%d, very low=%d\n",
            nrow(result), sum(result$certainty == "high"), sum(result$certainty == "moderate"),
            sum(result$certainty == "low"), sum(result$certainty == "very low")))
cat(sprintf("Wrote %s, %s\n", csv_path, json_path))