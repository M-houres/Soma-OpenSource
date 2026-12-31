#!/usr/bin/env Rscript

packages <- c("rms", "qs", "openxlsx", "optparse")
repos <- Sys.getenv("R_CRAN_REPO", unset = "https://cloud.r-project.org")
missing <- packages[!vapply(packages, requireNamespace, logical(1), quietly = TRUE)]

if (length(missing) == 0) {
  message("All model-calibration-curve R dependencies are already installed.")
  quit(status = 0)
}

message("Installing missing R packages: ", paste(missing, collapse = ", "))
install.packages(missing, repos = repos)

still_missing <- packages[!vapply(packages, requireNamespace, logical(1), quietly = TRUE)]
if (length(still_missing) > 0) {
  stop("Dependency installation failed: ", paste(still_missing, collapse = ", "))
}

message("Dependency installation complete.")
