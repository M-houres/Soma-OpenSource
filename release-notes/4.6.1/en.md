# Soma 4.6.1

## Highlights

- Fixed a Windows startup gap where the research engine could finish installing but remain unusable under a long user or data path.
- Native Windows research engines now launch directly through extended-length paths across installation verification, environment checks, provider sign-in, and agent execution.
- Fixed automatic network recovery when a package registry returns an HTTP throttling or server error.

## Known limitations

- This is an internal unsigned Windows exception release. Windows may show an unknown-publisher or Smart App Control warning.
- On Windows, R environments still require a data-root path within the managed Windows path budget. Soma reports that condition explicitly.
