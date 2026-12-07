import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockScryptSync } = vi.hoisted(() => ({
  mockScryptSync: vi.fn(),
}));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  mockScryptSync.mockImplementation(
    (...args: Parameters<typeof actual.scryptSync>) => actual.scryptSync(...args),
  );
  return {
    ...actual,
    scryptSync: mockScryptSync,
  };
});

import { decryptSecret, encryptSecret, maskSecret } from "./crypto";

describe("crypto secret helpers and key caching", () => {
  const prevSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    mockScryptSync.mockClear();
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  });

  it("encrypts/decrypts round-trip and handles plaintext or corrupted payloads", () => {
    process.env.SESSION_SECRET = "secret-alpha-123";
    const cipher = encryptSecret("my-api-key-中文");
    expect(cipher.startsWith("enc:v1:")).toBe(true);
    expect(decryptSecret(cipher)).toBe("my-api-key-中文");
    expect(decryptSecret("plain-value")).toBe("plain-value");
    expect(decryptSecret("enc:v1:invalid:tag:data")).toBe("");
  });

  it("caches derived key for the same SESSION_SECRET and re-derives on change", () => {
    process.env.SESSION_SECRET = "secret-cache-a";
    const c1 = encryptSecret("v1");
    const c2 = encryptSecret("v2");
    expect(decryptSecret(c1)).toBe("v1");
    expect(decryptSecret(c2)).toBe("v2");
    expect(mockScryptSync).toHaveBeenCalledTimes(1);

    process.env.SESSION_SECRET = "secret-cache-b";
    expect(decryptSecret(c1)).toBe("");
    expect(mockScryptSync).toHaveBeenCalledTimes(2);
  });

  it("masks secrets cleanly", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("12345678")).toBe("••••••••");
    expect(maskSecret("abcdefghijkl")).toBe("abcd••••••ijkl");
  });
});
