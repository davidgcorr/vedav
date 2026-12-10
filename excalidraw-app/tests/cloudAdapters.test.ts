import { createDropboxAdapter } from "../cloud/dropbox";
import { createGoogleDriveAdapter } from "../cloud/googleDrive";
import { CloudAuthError, CloudConflictError } from "../cloud/types";

const response = (
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) =>
  new Response(typeof data === "string" ? data : JSON.stringify(data), {
    status,
    headers,
  });

describe("Dropbox cloud adapter", () => {
  it.each([
    "Error in call to API function \"files/create_folder_v2\": Your app is not permitted to access this endpoint because it does not have the required scope 'files.content.write'. private-provider-data",
    {
      error: { ".tag": "missing_scope", required_scope: "files.content.write" },
      message: "private-provider-data",
    },
  ])(
    "explains missing folder permissions without exposing the response",
    async (body) => {
      const fetcher = vi.fn(
        async (url: RequestInfo | URL, init?: RequestInit) => {
          if (String(url).endsWith("get_current_account")) {
            return response({ account_id: "account" });
          }
          expect(JSON.parse(init!.body as string)).toEqual({
            path: "/VeDav",
            autorename: false,
          });
          return response(body, 400);
        },
      );
      const connect = () => createDropboxAdapter("private-test-token", fetcher);
      await expect(connect()).rejects.toThrow("files.content.write");
      await expect(connect()).rejects.not.toThrow("private-provider-data");
    },
  );

  it("paginates folders and uses revision-checked uploads and deletions", async () => {
    const fetcher = vi.fn(
      async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const route = String(url).split("/").at(-1);
        if (route === "get_current_account") {
          return response({ account_id: "account" });
        }
        if (route === "create_folder_v2") {
          return response({
            metadata: { ".tag": "folder", id: "root", path_display: "/VeDav" },
          });
        }
        if (route === "list_folder") {
          return response({
            entries: [
              { ".tag": "folder", id: "course", path_display: "/VeDav/Course" },
            ],
            has_more: true,
            cursor: "cursor",
          });
        }
        if (route === "continue") {
          return response({
            entries: [
              {
                ".tag": "file",
                id: "file",
                path_display: "/VeDav/Course/one.excalidraw",
                rev: "r1",
              },
              {
                ".tag": "file",
                id: "ignore",
                path_display: "/VeDav/readme.txt",
                rev: "r1",
              },
            ],
            has_more: false,
          });
        }
        if (route === "upload") {
          expect(
            JSON.parse(
              (init!.headers as Record<string, string>)["Dropbox-API-Arg"],
            ),
          ).toMatchObject({
            mode: { ".tag": "update", update: "r1" },
            strict_conflict: true,
          });
          return response({
            ".tag": "file",
            id: "file",
            path_display: "/VeDav/Course/one.excalidraw",
            rev: "r2",
          });
        }
        if (route === "delete_v2") {
          expect(JSON.parse(init!.body as string)).toEqual({
            path: "file",
            parent_rev: "r2",
          });
          return response({});
        }
        throw new Error(`Unexpected route ${route}`);
      },
    );
    const adapter = await createDropboxAdapter("private-test-token", fetcher);
    const entries = await adapter.list();
    expect(entries.map((entry) => entry.path)).toEqual([
      "Course",
      "Course/one.excalidraw",
    ]);
    const updated = await adapter.write(
      "Course/one.excalidraw",
      "scene",
      entries[1],
    );
    expect(updated.version).toBe("r2");
    await adapter.trash(updated);
  });

  it("does not expose provider response bodies containing credentials in errors", async () => {
    const fetcher = vi.fn(async () =>
      response({ secret: "must-never-be-shown" }, 401),
    );
    await expect(
      createDropboxAdapter("private-test-token", fetcher),
    ).rejects.toBeInstanceOf(CloudAuthError);
    await expect(
      createDropboxAdapter("private-test-token", fetcher),
    ).rejects.not.toThrow("must-never-be-shown");
  });
});

describe("Google Drive cloud adapter", () => {
  it.each([
    ["accessNotConfigured", "Google Drive API is disabled"],
    ["SERVICE_DISABLED", "Google Drive API is disabled"],
    ["ACCESS_TOKEN_SCOPE_INSUFFICIENT", "permission was not granted"],
    ["domainPolicy", "administrator has blocked"],
    ["userRateLimitExceeded", "rate limited"],
    ["unknown", "Cloud request failed (403)"],
  ])(
    "explains %s without exposing provider messages",
    async (reason, expected) => {
      const fetcher = vi.fn(async () =>
        response(
          {
            error: {
              message: "private-provider-data",
              errors: [{ reason }],
              details: [{ reason }],
            },
          },
          403,
        ),
      );
      const connect = () =>
        createGoogleDriveAdapter(
          "private-test-token",
          document.defaultView! as Window & typeof globalThis,
          fetcher,
        );
      await expect(connect()).rejects.toThrow(expected);
      await expect(connect()).rejects.not.toThrow("private-provider-data");
      expect(fetcher).toHaveBeenCalledTimes(2);
    },
  );

  const setup = async (etag: string | null) => {
    const fetcher = vi.fn(
      async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const value = new URL(String(url));
        if (value.pathname.endsWith("/about")) {
          return response({ user: { permissionId: "account" } });
        }
        if (value.pathname === "/drive/v3/files" && !init?.method) {
          const q = value.searchParams.get("q")!;
          if (q.includes("appProperties")) {
            return response({
              files: [
                {
                  id: "root",
                  name: "VeDav",
                  mimeType: "application/vnd.google-apps.folder",
                  version: "1",
                },
              ],
            });
          }
          return response({
            files: [
              {
                id: "file",
                name: "one.excalidraw",
                mimeType: "application/vnd.excalidraw+json",
                version: "1",
              },
            ],
          });
        }
        if (value.pathname === "/drive/v3/files/file") {
          return response(
            {
              id: "file",
              name: "one.excalidraw",
              mimeType: "application/vnd.excalidraw+json",
              version: "1",
            },
            200,
            etag ? { ETag: etag } : {},
          );
        }
        if (value.pathname === "/upload/drive/v3/files/file") {
          expect((init!.headers as Record<string, string>)["If-Match"]).toBe(
            '"v1"',
          );
          expect(init!.body).toContain("scene with images");
          return response({
            id: "file",
            name: "one.excalidraw",
            mimeType: "application/vnd.excalidraw+json",
            version: "2",
          });
        }
        throw new Error(`Unexpected route ${value.pathname}`);
      },
    );
    const adapter = await createGoogleDriveAdapter(
      "private-test-token",
      document.defaultView! as Window & typeof globalThis,
      fetcher,
    );
    return { adapter, fetcher };
  };

  it("updates only the inspected revision using a conditional multipart upload", async () => {
    const { adapter } = await setup('"v1"');
    const [entry] = await adapter.list();
    expect(
      (await adapter.write(entry.path, "scene with images", entry)).version,
    ).toBe("2");
  });

  it("refuses an unchecked overwrite when Google does not expose a revision ETag", async () => {
    const { adapter, fetcher } = await setup(null);
    const [entry] = await adapter.list();
    await expect(
      adapter.write(entry.path, "scene with images", entry),
    ).rejects.toBeInstanceOf(CloudConflictError);
    expect(
      fetcher.mock.calls.some(([url]) => String(url).includes("/upload/")),
    ).toBe(false);
  });
});
