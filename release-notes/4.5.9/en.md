## Soma 4.5.9

Soma 4.5.9 expands the research workflow system, adds WeChat sign-in, and refines account, resource, and runtime recovery experiences.

### Research resources

- Specialist cards no longer show incomplete-dependency warnings, and the library summary no longer highlights a zero ready count.
- Skill groups show installation progress only when some Skills from the group are installed, reducing repeated empty-state metadata.
- Database details omit the verification-date row when no verified date exists, removing the conflict with a search-ready status.

### Research workflows

- The workflow library now organizes 154 research templates by research stage, method, and supporting capabilities.
- Workflow cards use compact, readable layouts across wide and narrow windows, with clear module groups and resource requirements.
- Workflow steps now show research-specific names and recommended Skills, databases, connectors, and Specialists.

### Account and top-up

- WeChat QR sign-in is available alongside phone sign-in, with a verification flow for linking a phone number when required.
- Point top-up now presents four plans in a clearer comparison layout with a recommended value option.
- The account surface explains how points are used and shows new-user trial usage more clearly.

### Reliability and security

- ACP session recovery now isolates repeated resume requests by startup generation, preventing stale connection attempts from blocking a replacement startup.
- Office spreadsheet preview search now covers offscreen cells across XLSX and XLS worksheets.
- Notebook runtime-pack downloads no longer trigger a transport parser crash when a response closes during asynchronous disk backpressure.
- Updated runtime dependencies used for archive parsing, WebSockets, HTTP services, and internationalization.
- Migrated archive parsing to the current API while retaining path traversal, symlink, duplicate-entry, size-limit, and malicious-compression defenses.
- The production dependency security audit now reports zero known vulnerabilities.
