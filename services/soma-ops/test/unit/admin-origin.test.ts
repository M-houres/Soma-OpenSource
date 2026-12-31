import type { FastifyReply, FastifyRequest } from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminAuthHook } from "../../src/auth-hooks.js";

const authenticate = vi.fn(async () => ({
  adminId: "admin-1",
  role: "super_admin" as const,
  mfaEnrollmentRequired: false
}));

const hook = createAdminAuthHook({ authenticate } as never);

function request(
  overrides: {
    method?: string;
    headers?: Record<string, string>;
    cookies?: Record<string, string>;
  } = {}
): FastifyRequest {
  return {
    method: overrides.method ?? "POST",
    url: "/v1/admin/settings",
    headers: overrides.headers ?? {},
    cookies: overrides.cookies ?? {}
  } as unknown as FastifyRequest;
}

const run = (input: FastifyRequest): Promise<unknown> =>
  (hook as unknown as (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>)(
    input,
    {} as FastifyReply
  );

describe("admin cookie origin guard", () => {
  beforeEach(() => {
    authenticate.mockClear();
  });

  it("rejects a cross-site cookie write", async () => {
    await expect(
      run(
        request({
          headers: { "sec-fetch-site": "cross-site" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "admin_origin_rejected" });
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("rejects a same-site-but-not-same-origin cookie write", async () => {
    await expect(
      run(
        request({
          headers: { "sec-fetch-site": "same-site" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "admin_origin_rejected" });
  });

  it("allows a same-origin cookie write", async () => {
    await expect(
      run(
        request({
          headers: { "sec-fetch-site": "same-origin" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).resolves.toBeUndefined();
    expect(authenticate).toHaveBeenCalledWith("token");
  });

  it("falls back to Origin when Fetch Metadata is unavailable", async () => {
    await expect(
      run(
        request({
          headers: { host: "soma.restin.top", origin: "https://evil.test" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).rejects.toMatchObject({ statusCode: 403, code: "admin_origin_rejected" });

    await expect(
      run(
        request({
          headers: { host: "soma.restin.top", origin: "https://soma.restin.top" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).resolves.toBeUndefined();
  });

  it("accepts a recent Referer when Origin is absent", async () => {
    await expect(
      run(
        request({
          headers: { host: "soma.restin.top", referer: "https://soma.restin.top/admin/" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).resolves.toBeUndefined();
  });

  it("rejects an opaque or unparsable Origin", async () => {
    for (const origin of ["null", "not a url"]) {
      await expect(
        run(
          request({
            headers: { host: "soma.restin.top", origin },
            cookies: { soma_admin_session: "token" }
          })
        )
      ).rejects.toMatchObject({ statusCode: 403, code: "admin_origin_rejected" });
    }
  });

  it("does not apply the browser-source rule to Bearer callers", async () => {
    await expect(
      run(
        request({
          headers: { authorization: "Bearer script-token", "sec-fetch-site": "cross-site" }
        })
      )
    ).resolves.toBeUndefined();
    expect(authenticate).toHaveBeenCalledWith("script-token");
  });

  it("does not apply the browser-source rule to safe methods", async () => {
    await expect(
      run(
        request({
          method: "GET",
          headers: { "sec-fetch-site": "cross-site" },
          cookies: { soma_admin_session: "token" }
        })
      )
    ).resolves.toBeUndefined();
  });
});
