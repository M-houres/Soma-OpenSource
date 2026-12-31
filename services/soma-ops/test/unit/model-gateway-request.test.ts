import { describe, expect, it } from "vitest";
import { AppError } from "../../src/lib/errors.js";
import { assertNoUnmeteredServerTools } from "../../src/routes/model-gateway.js";

describe("model gateway server-side tool guard", () => {
  it("allows ordinary function tools and string tool choices", () => {
    expect(() =>
      assertNoUnmeteredServerTools({
        tools: [
          {
            type: "function",
            function: { name: "search_library", parameters: { type: "object" } }
          }
        ],
        tool_choice: "auto"
      })
    ).not.toThrow();
  });

  it.each([
    [{ tools: [{ type: "web_search" }] }, "unsupported_server_side_tool"],
    [{ tools: [{ type: "function" }, { type: "web_search_preview" }] }, "unsupported_server_side_tool"],
    [{ tool_choice: { type: "web_search" } }, "unsupported_server_side_tool"],
    [{ web_search_options: {} }, "unsupported_server_side_tool"],
    [{ enable_search: true }, "unsupported_server_side_tool"]
  ])("rejects unmetered provider tools before reserving credit", (body, code) => {
    try {
      assertNoUnmeteredServerTools(body);
      throw new Error("Expected the request to be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({ statusCode: 400, code });
    }
  });
});
