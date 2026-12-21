import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRelayLimits, isUpstreamConfigured, relayChatRequest, resolveModel } from "./index";

const ENV_KEYS = [
  "GATEWAY_UPSTREAM_URL",
  "GATEWAY_UPSTREAM_API_KEY",
  "GATEWAY_DEFAULT_MODEL",
  "GATEWAY_ALLOWED_MODELS",
  "GATEWAY_MAX_OUTPUT_TOKENS",
  "GATEWAY_MAX_INPUT_CHARS",
] as const;

const hello = [{ role: "user" as const, content: "Hello" }];

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const key of ENV_KEYS) delete process.env[key];
});

describe("checkRelayLimits", () => {
  it("accepts a request that names no model and no max_tokens", () => {
    expect(checkRelayLimits({ messages: hello })).toBeNull();
  });

  it("allows only the default model unless an allowlist is configured", () => {
    expect(checkRelayLimits({ model: "claude-haiku-5-5", messages: hello })).toBeNull();
    expect(checkRelayLimits({ model: "claude-opus-4-1", messages: hello })).toMatch(
      /not available/,
    );
  });

  it("reads a comma-separated allowlist, ignoring blanks and spaces", () => {
    process.env.GATEWAY_ALLOWED_MODELS = " model-a , ,model-b ";
    expect(checkRelayLimits({ model: "model-b", messages: hello })).toBeNull();
    expect(checkRelayLimits({ model: "model-c", messages: hello })).toBe(
      'Model "model-c" is not available. Allowed: model-a, model-b.',
    );
  });

  it("applies the allowlist to a request that names no model", () => {
    process.env.GATEWAY_ALLOWED_MODELS = "claude-haiku-4-5";
    expect(resolveModel()).toBe("claude-haiku-4-5");
    expect(checkRelayLimits({ messages: hello })).toBeNull();
    expect(checkRelayLimits({ model: "claude-haiku-5-5", messages: hello })).toMatch(
      /not available/,
    );
  });

  it("treats an empty allowlist variable as unset", () => {
    process.env.GATEWAY_ALLOWED_MODELS = "";
    expect(checkRelayLimits({ messages: hello })).toBeNull();
  });

  it("refuses an assistant prefill for Claude Haiku 5.x but not for Haiku 4.5", () => {
    const prefill = [...hello, { role: "assistant" as const, content: "Sure," }];
    expect(checkRelayLimits({ messages: prefill })).toMatch(/must end with a user turn/);
    process.env.GATEWAY_ALLOWED_MODELS = "claude-haiku-4-5";
    expect(checkRelayLimits({ messages: prefill })).toBeNull();
  });

  it.each([0, -1, 1025, 1.5, Number.NaN])("rejects max_tokens of %s", (maxTokens) => {
    expect(checkRelayLimits({ messages: hello, max_tokens: maxTokens })).toBe(
      '"max_tokens" must be between 1 and 1024.',
    );
  });

  it("accepts max_tokens at both ends of the range", () => {
    expect(checkRelayLimits({ messages: hello, max_tokens: 1 })).toBeNull();
    expect(checkRelayLimits({ messages: hello, max_tokens: 1024 })).toBeNull();
  });

  it("honours a configured output cap and ignores an invalid one", () => {
    process.env.GATEWAY_MAX_OUTPUT_TOKENS = "64";
    expect(checkRelayLimits({ messages: hello, max_tokens: 65 })).toMatch(/between 1 and 64/);
    process.env.GATEWAY_MAX_OUTPUT_TOKENS = "-5";
    expect(checkRelayLimits({ messages: hello, max_tokens: 1000 })).toBeNull();
  });

  it("caps the total prompt size across every message", () => {
    process.env.GATEWAY_MAX_INPUT_CHARS = "10";
    const at = [
      { role: "user" as const, content: "1234" },
      { role: "assistant" as const, content: "123" },
      { role: "user" as const, content: "567" },
    ];
    expect(checkRelayLimits({ messages: at })).toBeNull();
    expect(checkRelayLimits({ messages: [...at, { role: "user" as const, content: "x" }] })).toBe(
      "Messages must total at most 10 characters.",
    );
  });

  it("treats non-string content as over the limit instead of letting it through", () => {
    const messages = [{ role: "user", content: { evil: true } }] as unknown as typeof hello;
    expect(checkRelayLimits({ messages })).toMatch(/at most/);
  });
});

describe("relayChatRequest", () => {
  it("answers 503 without calling out when no upstream key is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(isUpstreamConfigured()).toBe(false);
    const result = await relayChatRequest({ messages: hello });
    expect(result).toMatchObject({ ok: false, status: 503, text: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 400 without calling out when the request breaks a limit", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await relayChatRequest({ messages: hello, max_tokens: 99_999 });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts an Anthropic Messages request and extracts the first text block", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    process.env.GATEWAY_UPSTREAM_URL = "https://mock.example/v1/messages";
    const body = { content: [{ type: "text", text: "Hi there" }] };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body)));
    vi.stubGlobal("fetch", fetchMock);

    const result = await relayChatRequest({ messages: hello });

    expect(result).toEqual({ ok: true, status: 200, raw: body, text: "Hi there" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://mock.example/v1/messages");
    expect(init.headers).toMatchObject({ "x-api-key": "sk-test" });
    expect(JSON.parse(init.body)).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 256,
      messages: hello,
      thinking: { type: "disabled" },
    });
  });

  it("finds the text block after any thinking blocks", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    const body = {
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text: "Answer" },
      ],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));
    const result = await relayChatRequest({ messages: hello });
    expect(result.text).toBe("Answer");
  });

  it("sends no thinking field for a model that is not Claude Haiku 5.x", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    process.env.GATEWAY_DEFAULT_MODEL = "claude-haiku-4-5";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await relayChatRequest({ messages: hello });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).not.toHaveProperty("thinking");
  });

  it("sends a request that names no model to the allowed model, not the unlisted default", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    process.env.GATEWAY_ALLOWED_MODELS = "claude-haiku-4-5";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await relayChatRequest({ messages: hello });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.model).toBe("claude-haiku-4-5");
    expect(body).not.toHaveProperty("thinking");
  });

  it("falls back to the built-in default when GATEWAY_DEFAULT_MODEL is empty", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    process.env.GATEWAY_DEFAULT_MODEL = "";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await relayChatRequest({ messages: hello });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).model).toBe("claude-haiku-5-5");
  });

  it("passes an upstream error through with no text", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    const body = { type: "error", error: { type: "overloaded_error" } };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 529 })),
    );
    const result = await relayChatRequest({ messages: hello });
    expect(result).toEqual({ ok: false, status: 529, raw: body, text: null });
  });

  it("reports a non-JSON upstream answer instead of throwing", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
    const result = await relayChatRequest({ messages: hello });
    expect(result).toMatchObject({
      ok: false,
      status: 502,
      raw: { error: "Upstream returned a non-JSON response." },
    });
  });

  it("answers 502 when the upstream cannot be reached", async () => {
    process.env.GATEWAY_UPSTREAM_API_KEY = "sk-test";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const result = await relayChatRequest({ messages: hello });
    expect(result).toEqual({ ok: false, status: 502, raw: { error: "ECONNREFUSED" }, text: null });
  });
});
