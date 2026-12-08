/**
 * The token-refresh logic, with a fake fetch (no server needed).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, refreshSession, setSessionLostHandler, tokenStore } from "./client";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const expired = () => json(401, { error: { code: "TOKEN_EXPIRED", message: "expired", requestId: "r1" } });
const refreshed = (token: string) =>
  json(200, { data: { tokenType: "Bearer", accessToken: token, accessTokenExpiresAt: "2026-12-08T00:00:00Z", user: { id: "u1" } } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  tokenStore.set("old-token");
  setSessionLostHandler(null);
});
afterEach(() => vi.unstubAllGlobals());

const authHeaderOf = (call: unknown[]) => (call[1] as RequestInit).headers as Record<string, string>;

describe("apiRequest", () => {
  it("sends the access token as a Bearer header", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: 1 }));
    await apiRequest("/auth/me");
    expect(authHeaderOf(fetchMock.mock.calls[0]!).Authorization).toBe("Bearer old-token");
  });

  it("on TOKEN_EXPIRED: refreshes once, then retries with the new token", async () => {
    fetchMock.mockResolvedValueOnce(expired()).mockResolvedValueOnce(refreshed("new-token")).mockResolvedValueOnce(json(200, { data: "ok" }));
    await expect(apiRequest("/visits")).resolves.toEqual({ data: "ok" });
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["/api/v1/visits", "/api/v1/auth/refresh", "/api/v1/visits"]);
    expect(authHeaderOf(fetchMock.mock.calls[2]!).Authorization).toBe("Bearer new-token");
  });

  it("single flight: five requests that expire together share ONE refresh call", async () => {
    let resolveRefresh!: (r: Response) => void;
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/v1/auth/refresh") return new Promise<Response>((r) => (resolveRefresh = r));
      return Promise.resolve(tokenStore.get() === "new-token" ? json(200, { data: url }) : expired());
    });
    const pending = Promise.all(Array.from({ length: 5 }, (_, i) => apiRequest(`/item/${i}`)));
    await vi.waitFor(() => expect(resolveRefresh).toBeDefined());
    await new Promise((r) => setTimeout(r, 10)); // let all five reach the refresh step
    resolveRefresh(refreshed("new-token"));
    await pending;
    const refreshCalls = fetchMock.mock.calls.filter((c) => c[0] === "/api/v1/auth/refresh");
    expect(refreshCalls).toHaveLength(1);
  });

  it("when the refresh fails, reports the lost session and throws the 401", async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    fetchMock
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(json(401, { error: { code: "REFRESH_TOKEN_REUSED", message: "reused", requestId: "r2" } }));
    await expect(apiRequest("/visits")).rejects.toMatchObject({ status: 401, code: "TOKEN_EXPIRED" });
    expect(lost).toHaveBeenCalledOnce();
    expect(tokenStore.get()).toBeNull();
  });

  it("a wrong password on login is NOT a lost session", async () => {
    const lost = vi.fn();
    setSessionLostHandler(lost);
    tokenStore.set(null);
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect.", requestId: "r3" } }));
    const err = await apiRequest("/auth/login", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).message).toBe("Email or password is incorrect.");
    expect(lost).not.toHaveBeenCalled();
  });

  it("a bare 500 from the dev proxy (API not running) gets a clear message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Internal Server Error", { status: 500 }));
    await expect(apiRequest("/auth/login", { method: "POST", body: {} })).rejects.toThrow(/API is not responding/);
  });

  it("a real API 500 keeps the API's own message and request id", async () => {
    fetchMock.mockResolvedValueOnce(json(500, { error: { code: "INTERNAL_ERROR", message: "Something went wrong on our side.", requestId: "r9" } }));
    await expect(apiRequest("/visits")).rejects.toMatchObject({ message: "Something went wrong on our side.", requestId: "r9" });
  });

  it("turns a network failure into a friendly ApiError", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(apiRequest("/visits")).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });
});

describe("refreshSession", () => {
  it("returns null (not an error) when there is no session", async () => {
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: "UNAUTHENTICATED", message: "x", requestId: "r" } }));
    await expect(refreshSession()).resolves.toBeNull();
  });
});
