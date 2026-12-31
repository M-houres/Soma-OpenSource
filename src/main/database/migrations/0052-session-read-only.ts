// Imported Session packages are read-only because their authority is an external archive.
// Persist the projection fact so startup summaries keep the same read-only semantics until the
// full Session JSON is opened.
const sessionReadOnlyMigration = {
  id: '0052_session_read_only',
  statements: [`ALTER TABLE "Session" ADD COLUMN "readOnly" BOOLEAN NOT NULL DEFAULT false`],
  operations: [],
  verifiers: [{ kind: 'column-exists', version: 1, table: 'Session', column: 'readOnly' }]
} as const

export { sessionReadOnlyMigration }
