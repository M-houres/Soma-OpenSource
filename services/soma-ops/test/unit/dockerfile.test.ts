import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dockerfile = readFileSync(new URL("../../Dockerfile", import.meta.url), "utf8");
const compose = readFileSync(new URL("../../docker-compose.yml", import.meta.url), "utf8");
const productionCompose = readFileSync(
  new URL("../../deploy/docker-compose.production-g4.yml", import.meta.url),
  "utf8"
);

describe("Ops production image startup", () => {
  it("builds the idempotent credit catalog seeder", () => {
    expect(dockerfile).toContain("scripts/seed-credit-catalog.ts");
  });

  it("prepares writable volume mount points for the non-root runtime", () => {
    expect(dockerfile).toContain("mkdir -p /var/backups/soma /data/case-packages");
    expect(dockerfile).toContain("chown node:node /var/backups/soma /data/case-packages");
  });

  it("uses the shared container entrypoint", () => {
    expect(dockerfile).toContain('COPY scripts/docker-entrypoint.sh ./scripts/');
    expect(dockerfile).toContain('CMD ["sh", "scripts/docker-entrypoint.sh"]');
  });

  it("runs migrations, base seeds and the credit catalog before serving", () => {
    const entrypoint = readFileSync(
      new URL("../../scripts/docker-entrypoint.sh", import.meta.url),
      "utf8"
    );
    expect(entrypoint).toContain("node dist/scripts/migrate.js");
    expect(entrypoint).toContain("node dist/scripts/seed.js");
    expect(entrypoint).toContain("node dist/scripts/seed-credit-catalog.js");
    expect(entrypoint).toContain("exec node dist/src/server.js");
  });
});

describe("Ops container hardening", () => {
  it("runs the application without root privileges or a writable root filesystem", () => {
    for (const value of [compose, productionCompose]) {
      expect(value).toContain("user: node");
      expect(value).toContain("read_only: true");
      expect(value).toContain("/tmp:size=64m,mode=1777");
      expect(value).toContain("no-new-privileges:true");
      expect(value).toContain("cap_drop:\n      - ALL");
    }
  });

  it("requires an explicit production image tag instead of a stale hard-coded tag", () => {
    expect(productionCompose).toContain(
      "image: soma-ops-app:${SOMA_OPS_IMAGE_TAG:?SOMA_OPS_IMAGE_TAG is required}"
    );
    expect(productionCompose).not.toMatch(/image: soma-ops-app:2026\d+/u);
  });

  it("binds application and database ports to loopback only", () => {
    for (const value of [compose, productionCompose]) {
      expect(value).toContain("127.0.0.1:${POSTGRES_PORT:-55432}:5432");
      expect(value).toContain("127.0.0.1:${SOMA_OPS_PORT:-8088}:8088");
      expect(value).not.toContain("'${POSTGRES_PORT:-55432}:5432'");
      expect(value).not.toContain("'${SOMA_OPS_PORT:-8088}:8088'");
    }
  });
});
