// Durable singleton pointer for the default Project behind "New research". The fixed pointer id
// prevents duplicate defaults across windows or restarts; the unique projectId prevents one Project
// from being claimed by two pointer rows.
const somaDefaultResearchProjectMigration = {
  id: '0051_soma_default_research_project',
  statements: [
    `CREATE TABLE IF NOT EXISTS "SomaDefaultResearchProject" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SomaDefaultResearchProject_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "SomaDefaultResearchProject_projectId_key" ON "SomaDefaultResearchProject"("projectId");`
  ],
  operations: [],
  verifiers: [
    { kind: 'table-exists', version: 1, table: 'SomaDefaultResearchProject' },
    {
      kind: 'foreign-key-exists',
      version: 2,
      table: 'SomaDefaultResearchProject',
      column: 'projectId',
      referencedTable: 'Project',
      referencedColumn: 'id',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE'
    },
    {
      kind: 'indexes-exist',
      version: 1,
      indexes: [
        {
          name: 'SomaDefaultResearchProject_projectId_key',
          sql: 'CREATE UNIQUE INDEX "SomaDefaultResearchProject_projectId_key" ON "SomaDefaultResearchProject"("projectId")'
        }
      ]
    }
  ]
} as const

export { somaDefaultResearchProjectMigration }
