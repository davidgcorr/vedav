import { authorizeDropbox, authorizeGoogle } from "../cloud/auth";

const owner = document.defaultView! as Window & typeof globalThis;
describe("browser cloud authorization", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("validates the Dropbox popup source and state and exchanges a PKCE code without a secret", async () => {
    const popup = {
      closed: false,
      location: { href: "about:blank" },
      close: vi.fn(),
    };
    vi.spyOn(owner, "open").mockReturnValue(popup as unknown as Window);
    const fetcher = vi
      .spyOn(owner, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify({ access_token: "test-token", expires_in: 3600 }),
        ),
      );
    const result = authorizeDropbox(owner, "public-app-key");
    await vi.waitFor(() =>
      expect(popup.location.href).toContain("code_challenge_method=S256"),
    );
    const url = new owner.URL(popup.location.href);
    expect(url.searchParams.get("token_access_type")).toBe("online");
    expect(url.searchParams.get("scope")?.split(" ")).toEqual([
      "account_info.read",
      "files.metadata.read",
      "files.content.read",
      "files.content.write",
    ]);
    expect(url.searchParams.get("redirect_uri")).toContain("cloud-auth.html");
    owner.dispatchEvent(
      new owner.MessageEvent("message", {
        origin: owner.location.origin,
        source: popup as unknown as Window,
        data: { type: "vedav:dropbox-auth", state: "wrong", code: "bad" },
      }),
    );
    expect(fetcher).not.toHaveBeenCalled();
    owner.dispatchEvent(
      new owner.MessageEvent("message", {
        origin: "https://untrusted.example",
        source: popup as unknown as Window,
        data: {
          type: "vedav:dropbox-auth",
          state: url.searchParams.get("state"),
          code: "bad",
        },
      }),
    );
    expect(fetcher).not.toHaveBeenCalled();
    owner.dispatchEvent(
      new owner.MessageEvent("message", {
        origin: owner.location.origin,
        source: popup as unknown as Window,
        data: {
          type: "vedav:dropbox-auth",
          state: url.searchParams.get("state"),
          code: "valid-code",
        },
      }),
    );
    expect((await result).token).toBe("test-token");
    const body = new owner.URLSearchParams(
      fetcher.mock.calls[0][1]!.body as string,
    );
    expect(body.get("code")).toBe("valid-code");
    expect(body.get("client_id")).toBe("public-app-key");
    expect(body.get("client_secret")).toBeNull();
    expect(body.get("code_verifier")!.length).toBeGreaterThanOrEqual(43);
    expect(popup.close).toHaveBeenCalled();
  });

  it("handles a blocked Dropbox popup without making a token request", async () => {
    vi.spyOn(owner, "open").mockReturnValue(null);
    await expect(authorizeDropbox(owner, "public-key")).rejects.toThrow(
      "popup",
    );
  });

  it("requests only Drive file scope and retains short-lived tokens in memory", async () => {
    let config!: {
      scope: string;
      callback: (data: { access_token: string; expires_in: number }) => void;
    };
    const requestAccessToken = vi.fn(() =>
      config.callback({ access_token: "memory-token", expires_in: 3600 }),
    );
    vi.stubGlobal("google", {
      accounts: {
        oauth2: {
          initTokenClient: vi.fn((value) => {
            config = value;
            return { requestAccessToken };
          }),
        },
      },
    });
    const result = await authorizeGoogle(owner, "public-client-id");
    expect(config.scope).toBe("https://www.googleapis.com/auth/drive.file");
    expect(result.token).toBe("memory-token");
    expect(result.expiresAt).toBeGreaterThan(Date.now());
    expect(owner.localStorage.getItem("memory-token")).toBeNull();
  });
});
