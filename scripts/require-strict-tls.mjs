if (process.env.NODE_TLS_REJECT_UNAUTHORIZED !== '1') {
  console.error(
    'NODE_TLS_REJECT_UNAUTHORIZED must be explicitly set to 1 for builds, releases, and production dependency audits.'
  )
  process.exit(1)
}
