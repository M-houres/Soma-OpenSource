#!/usr/bin/env Rscript
# Apply the RoB 2 domain judgements and overall-risk algorithm to one or more studies.
# Input: a JSON object, an array of studies, or {"studies": [...]}.

usage <- function() {
  cat(paste0(
    "Usage: Rscript scripts/rob2.R --study <study.json> --out <rob2.csv>\n",
    "  --allow-incomplete   Treat missing domains as 'some concerns' instead of failing\n",
    "Input: study/outcome/timepoint plus domains.randomization, deviations, missing,\n",
    "       measurement and selection. Each domain is a judgement string or an object\n",
    "       with judgement, support and optional signals.\n",
    "Outputs: <out> summary CSV, <base>.domains.csv, <base>.json.\n"
  ))
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) == 0L || any(args %in% c("--help", "-h"))) {
  usage()
  quit(status = 0L)
}
known <- c("--study", "--out", "--allow-incomplete", "--help", "-h")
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
`%||%` <- function(a, b) if (is.null(a)) b else a

study_path <- arg_value("--study", required = TRUE)
out_path <- arg_value("--out", required = TRUE)
allow_incomplete <- "--allow-incomplete" %in% args
if (!file.exists(study_path)) stop(sprintf("Input file not found: %s", study_path), call. = FALSE)
if (!requireNamespace("jsonlite", quietly = TRUE)) {
  stop("Package 'jsonlite' is required. Install it in the managed R environment.", call. = FALSE)
}

doc <- jsonlite::fromJSON(study_path, simplifyVector = FALSE)
if (!is.null(doc$studies)) {
  studies <- doc$studies
} else if (!is.null(doc$study) || !is.null(doc$id) || !is.null(doc$domains)) {
  studies <- list(doc)
} else if (is.list(doc) && length(doc) > 0L &&
           all(vapply(doc, function(x) is.list(x) && (!is.null(x$domains) || !is.null(x$study)),
                      logical(1)))) {
  studies <- doc
} else {
  stop("Input must be a study object, an array of studies, or {studies: [...]}.", call. = FALSE)
}
if (length(studies) == 0L) stop("No studies found in input.", call. = FALSE)

normalise_name <- function(x) gsub("[^a-z0-9]+", "_", tolower(trimws(x)))
canonical_domains <- c("randomization", "deviations", "missing", "measurement", "selection")
aliases <- list(
  randomization = c("randomization", "randomisation", "random_sequence_generation", "allocation"),
  deviations = c("deviations", "deviation", "deviations_from_intended_interventions"),
  missing = c("missing", "missing_outcome_data", "missing_data"),
  measurement = c("measurement", "measurement_of_outcome", "outcome_measurement"),
  selection = c("selection", "selection_of_reported_result", "reporting", "selective_reporting")
)

normalise_judgement <- function(value) {
  key <- normalise_name(as.character(value))
  key <- gsub("_", " ", key)
  key <- gsub("\\s+", " ", key)
  if (key %in% c("low", "l")) return("low")
  if (key %in% c("some concerns", "some concern", "sc", "medium")) return("some concerns")
  if (key %in% c("high", "h")) return("high")
  if (key %in% c("no information", "ni", "unclear")) return("some concerns")
  stop(sprintf("Unknown RoB 2 judgement '%s'. Use low, some concerns, high, or no information.",
               value), call. = FALSE)
}

domain_value <- function(value, domain) {
  if (is.list(value)) {
    judgement <- value$judgement %||% value$judgment %||% value$risk %||% value$value
    support <- value$support %||% value$quote %||% value$page %||% ""
    signals <- value$signals
  } else {
    judgement <- value
    support <- ""
    signals <- NULL
  }
  if (is.null(judgement) || length(judgement) == 0L) {
    stop(sprintf("Domain '%s' has no judgement.", domain), call. = FALSE)
  }
  signal_text <- if (is.null(signals)) {
    ""
  } else if (is.list(signals)) {
    paste(vapply(names(signals), function(name) {
      paste0(name, "=", paste(unlist(signals[[name]]), collapse = "|"))
    }, character(1)), collapse = "; ")
  } else {
    paste(as.character(unlist(signals)), collapse = "; ")
  }
  list(judgement = normalise_judgement(judgement),
       support = as.character(support),
       signals = signal_text)
}

overall_risk <- function(judgements) {
  if (any(judgements == "high")) {
    return(list(overall = "high",
                rationale = "At least one domain is judged high risk."))
  }
  some <- sum(judgements == "some concerns")
  if (some >= 2L) {
    return(list(overall = "high",
                rationale = sprintf("%d domains are judged some concerns; RoB 2 overall is high.", some)))
  }
  if (some == 1L) {
    return(list(overall = "some concerns",
                rationale = "One domain is judged some concerns; overall is some concerns."))
  }
  list(overall = "low", rationale = "All five domains are judged low risk.")
}

summary_rows <- list()
long_rows <- list()
for (study in studies) {
  study_name <- as.character(study$study %||% study$id %||% study$name %||% "Unnamed study")
  outcome <- as.character(study$outcome %||% "not specified")
  timepoint <- as.character(study$timepoint %||% "")
  domains <- study$domains
  if (is.null(domains) || !is.list(domains)) {
    stop(sprintf("Study '%s' has no domains object.", study_name), call. = FALSE)
  }
  names(domains) <- normalise_name(names(domains))
  values <- list()
  for (domain in canonical_domains) {
    found <- NULL
    for (alias in aliases[[domain]]) {
      if (!is.null(domains[[alias]])) {
        found <- domains[[alias]]
        break
      }
    }
    if (is.null(found)) {
      if (!allow_incomplete) {
        stop(sprintf("Study '%s' is missing domain '%s'. Use --allow-incomplete to substitute 'some concerns'.",
                     study_name, domain), call. = FALSE)
      }
      values[[domain]] <- list(judgement = "some concerns", support = "not assessed",
                               signals = "missing domain substituted")
    } else {
      values[[domain]] <- domain_value(found, domain)
    }
  }
  judgements <- vapply(canonical_domains, function(domain) values[[domain]]$judgement,
                       character(1))
  overall <- overall_risk(judgements)
  summary_rows[[length(summary_rows) + 1L]] <- data.frame(
    study = study_name,
    outcome = outcome,
    timepoint = timepoint,
    overall = overall$overall,
    rationale = overall$rationale,
    n_low = sum(judgements == "low"),
    n_some_concerns = sum(judgements == "some concerns"),
    n_high = sum(judgements == "high"),
    stringsAsFactors = FALSE
  )
  for (domain in canonical_domains) {
    item <- values[[domain]]
    long_rows[[length(long_rows) + 1L]] <- data.frame(
      study = study_name,
      outcome = outcome,
      timepoint = timepoint,
      domain = domain,
      judgement = item$judgement,
      support = item$support,
      signals = item$signals,
      stringsAsFactors = FALSE
    )
  }
}

summary_table <- do.call(rbind, summary_rows)
long_table <- do.call(rbind, long_rows)

out_dir <- dirname(out_path)
if (!dir.exists(out_dir)) dir.create(out_dir, recursive = TRUE, showWarnings = FALSE)
base <- sub("\\.(csv|json)$", "", out_path, ignore.case = TRUE)
summary_path <- if (grepl("\\.csv$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".summary.csv")
domains_path <- paste0(base, ".domains.csv")
json_path <- if (grepl("\\.json$", out_path, ignore.case = TRUE)) out_path else paste0(base, ".json")

utils::write.csv(summary_table, summary_path, row.names = FALSE)
utils::write.csv(long_table, domains_path, row.names = FALSE)
jsonlite::write_json(list(
  schemaVersion = 1L,
  skill = "rob2-assessment",
  generatedAt = format(Sys.time(), "%Y-%m-%dT%H:%M:%SZ", tz = "UTC"),
  studies = summary_table,
  domains = long_table
), json_path, auto_unbox = TRUE, pretty = TRUE, digits = NA, null = "null")

cat(sprintf("RoB 2: %d study/studies assessed; overall low=%d, some concerns=%d, high=%d\n",
            nrow(summary_table), sum(summary_table$overall == "low"),
            sum(summary_table$overall == "some concerns"), sum(summary_table$overall == "high")))
cat(sprintf("Wrote %s, %s, %s\n", summary_path, domains_path, json_path))