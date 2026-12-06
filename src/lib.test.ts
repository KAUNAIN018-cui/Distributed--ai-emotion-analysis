import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, request } from "./api";
import { countLabels, DEFAULT_LIMITS, formatSeconds, niceTicks, parseMessages, validateMessages } from "./lib";

describe("parseMessages", () => {
  it("splits lines, trims and drops blanks (CRLF too)", () => {
    expect(parseMessages("  a \r\n\n b\n   \nc")).toEqual(["a", "b", "c"]);
    expect(parseMessages("")).toEqual([]);
  });
});

describe("validateMessages", () => {
  const limits = { ...DEFAULT_LIMITS, max_messages: 2, max_message_length: 5 };
  it("mirrors the API's request limits", () => {
    expect(validateMessages([], limits)).toMatch(/at least one/);
    expect(validateMessages(["a", "b", "c"], limits)).toMatch(/at most 2/);
    expect(validateMessages(["ok", "too long"], limits)).toMatch(/Message 2/);
    expect(validateMessages(["ok", "fine"], limits)).toBeNull();
    expect(validateMessages(["abcd", "abcd"], { ...limits, max_total_chars: 7 })).toMatch(/total at most 7/);
  });
});

describe("countLabels", () => {
  it("always includes the three VADER labels", () => {
    expect(countLabels([{ label: "Positive" }, { label: "Positive" }, { label: "Negative" }])).toEqual({
      Positive: 2,
      Neutral: 0,
      Negative: 1,
    });
  });
});

describe("formatSeconds", () => {
  it("picks a readable unit", () => {
    expect(formatSeconds(0.0000421)).toBe("42 µs");
    expect(formatSeconds(0.00512)).toBe("5.12 ms");
    expect(formatSeconds(0.25)).toBe("250.0 ms");
    expect(formatSeconds(3.456)).toBe("3.46 s");
    expect(formatSeconds(NaN)).toBe("—");
  });
});

describe("niceTicks", () => {
  it("covers the max with round steps", () => {
    expect(niceTicks(0.83)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(niceTicks(8)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(0)).toEqual([0, 1]);
    for (const m of [0.0031, 1.7, 13, 999]) {
      const t = niceTicks(m);
      expect(t[0]).toBe(0);
      expect(t[t.length - 1]).toBeGreaterThanOrEqual(m);
      expect(t.length).toBeLessThanOrEqual(7);
    }
  });
});

describe("request", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports an unreachable backend as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(request("/health")).rejects.toMatchObject({ name: "ApiError", status: 0 });
  });

  it("surfaces FastAPI string and validation details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail: "No valid messages provided" }, { status: 400 })));
    await expect(request("/analyze")).rejects.toThrow("No valid messages provided");

    const detail = [{ loc: ["body", "processors"], msg: "Input should be less than or equal to 32" }];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ detail }, { status: 422 })));
    await expect(request("/analyze")).rejects.toThrow("less than or equal to 32");
  });

  it("explains proxy errors when the backend is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
    const err = await request("/health").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toMatch(/not responding/);
  });

  it("returns parsed JSON on success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ status: "ok" })));
    await expect(request("/health")).resolves.toEqual({ status: "ok" });
  });
});
