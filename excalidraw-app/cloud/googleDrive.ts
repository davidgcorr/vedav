import {
  baseName,
  CloudConflictError,
  cloudResponse,
  parentPath,
  validCloudPath,
} from "./types";

import type { CloudAdapter, CloudEntry } from "./types";

type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  version: string;
};
const folderMime = "application/vnd.google-apps.folder";
export const createGoogleDriveAdapter = async (
  token: string,
  ownerWindow: Window & typeof globalThis,
  fetcher: typeof fetch = ownerWindow.fetch.bind(ownerWindow),
): Promise<CloudAdapter> => {
  const request = async (url: string, init?: RequestInit) => {
    const response = await fetcher(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...init?.headers },
    });
    if (response.status === 403) {
      // Only inspect known reason codes; never display Google's raw payload.
      const payload = await response
        .clone()
        .json()
        .catch(() => null);
      const reasons = new Set([
        ...(Array.isArray(payload?.error?.errors)
          ? payload.error.errors.map(
              (error: { reason?: unknown }) => error?.reason,
            )
          : []),
        ...(Array.isArray(payload?.error?.details)
          ? payload.error.details.map(
              (detail: { reason?: unknown }) => detail?.reason,
            )
          : []),
      ]);
      if (
        reasons.has("accessNotConfigured") ||
        reasons.has("SERVICE_DISABLED")
      ) {
        throw new Error(
          "Google Drive API is disabled for this installation. Enable Google Drive API in the Google Cloud project containing the OAuth client, wait a few minutes, then reconnect. Your local drawings are safe.",
        );
      }
      if (
        reasons.has("insufficientPermissions") ||
        reasons.has("ACCESS_TOKEN_SCOPE_INSUFFICIENT")
      ) {
        throw new Error(
          "Google Drive permission was not granted. Disconnect and reconnect Google Drive, and allow access to the files used by VeDav. Your local drawings are safe.",
        );
      }
      if (reasons.has("domainPolicy")) {
        throw new Error(
          "Your Google Workspace administrator has blocked Drive access for this app. Contact your administrator. Your local drawings are safe.",
        );
      }
      if (
        reasons.has("rateLimitExceeded") ||
        reasons.has("userRateLimitExceeded")
      ) {
        throw new Error(
          "Google Drive sync is rate limited. Try again shortly. Your local drawings are safe.",
        );
      }
    }
    return cloudResponse(response);
  };
  const metadata = async (id: string) => {
    const response = await request(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        id,
      )}?fields=id,name,mimeType,version`,
    );
    return {
      file: (await response.json()) as DriveFile,
      etag: response.headers.get("ETag"),
    };
  };
  const listFiles = async (query: string) => {
    const files: DriveFile[] = [];
    let pageToken = "";
    do {
      const params = new ownerWindow.URLSearchParams({
        q: query,
        fields: "nextPageToken,files(id,name,mimeType,version)",
        pageSize: "1000",
        ...(pageToken ? { pageToken } : {}),
      });
      const data = await (
        await request(`https://www.googleapis.com/drive/v3/files?${params}`)
      ).json();
      files.push(...data.files);
      pageToken = data.nextPageToken ?? "";
    } while (pageToken);
    return files;
  };
  const account = await (
    await request(
      "https://www.googleapis.com/drive/v3/about?fields=user(permissionId)",
    )
  ).json();
  const roots = await listFiles(
    "trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='vedav-root' and value='1' }",
  );
  if (roots.length > 1) {
    throw new Error(
      "More than one VeDav sync folder exists in Google Drive. Merge their contents into one folder and remove the extra folders before syncing.",
    );
  }
  if (typeof account.user?.permissionId !== "string") {
    throw new Error("Google Drive did not identify the connected account.");
  }
  let root = roots[0];
  if (!root) {
    root = await (
      await request(
        "https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,version",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "VeDav",
            mimeType: folderMime,
            appProperties: { "vedav-root": "1" },
          }),
        },
      )
    ).json();
  }
  const directories = new Map<string, string>([["", root.id]]);
  const convert = (file: DriveFile, path: string): CloudEntry => ({
    id: file.id,
    path,
    kind: file.mimeType === folderMime ? "folder" : "drawing",
    version: file.version,
  });
  const mkdir = async (path: string): Promise<CloudEntry> => {
    if (directories.has(path)) {
      return {
        id: directories.get(path)!,
        path,
        kind: "folder",
        version: "folder",
      };
    }
    const parent = await mkdir(parentPath(path));
    const existing = (
      await listFiles(`trashed = false and '${parent.id}' in parents`)
    ).find(
      (file) => file.name === baseName(path) && file.mimeType === folderMime,
    );
    const file =
      existing ??
      (await (
        await request(
          "https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,version",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: baseName(path),
              mimeType: folderMime,
              parents: [parent.id],
            }),
          },
        )
      ).json());
    directories.set(path, file.id);
    return convert(file, path);
  };
  return {
    provider: "google",
    accountId: account.user.permissionId,
    async list() {
      const entries: CloudEntry[] = [];
      directories.clear();
      directories.set("", root.id);
      const queue = [{ id: root.id, path: "" }];
      const visited = new Set<string>();
      for (let index = 0; index < queue.length; index++) {
        const parent = queue[index];
        if (visited.has(parent.id)) {
          continue;
        }
        visited.add(parent.id);
        for (const file of await listFiles(
          `trashed = false and '${parent.id}' in parents`,
        )) {
          const path = parent.path ? `${parent.path}/${file.name}` : file.name;
          if (!validCloudPath(path)) {
            continue;
          }
          const entry = convert(file, path);
          if (entry.kind === "folder") {
            directories.set(path, entry.id);
            queue.push({ id: entry.id, path });
          }
          if (entry.kind === "folder" || /\.excalidraw$/i.test(file.name)) {
            entries.push(entry);
          }
        }
      }
      // Google Drive permits duplicate sibling names. Never silently pick one.
      const paths = new Set<string>();
      for (const entry of entries) {
        if (paths.has(entry.path)) {
          throw new Error(
            "Google Drive contains duplicate file or folder names inside VeDav. Rename the duplicates in Drive and sync again.",
          );
        }
        paths.add(entry.path);
      }
      return entries;
    },
    async read(entry) {
      const response = await request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          entry.id,
        )}?alt=media`,
      );
      const text = await response.text();
      if ((await metadata(entry.id)).file.version !== entry.version) {
        throw new CloudConflictError(
          "Google Drive changed during download. Sync again.",
        );
      }
      return text;
    },
    mkdir,
    async write(path, content, previous) {
      const parent = await mkdir(parentPath(path));
      let etag: string | null = null;
      if (previous) {
        const current = await metadata(previous.id);
        if (current.file.version !== previous.version || !current.etag) {
          throw new CloudConflictError(
            "The cloud revision cannot safely be replaced. Saving a conflict copy instead.",
          );
        }
        etag = current.etag;
      }
      const boundary = "vedav_cloud_upload";
      const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        {
          name: baseName(path),
          mimeType: "application/vnd.excalidraw+json",
          ...(!previous ? { parents: [parent.id] } : {}),
        },
      )}\r\n--${boundary}\r\nContent-Type: application/vnd.excalidraw+json\r\n\r\n${content}\r\n--${boundary}--`;
      const response = await request(
        `https://www.googleapis.com/upload/drive/v3/files${
          previous ? `/${encodeURIComponent(previous.id)}` : ""
        }?uploadType=multipart&fields=id,name,mimeType,version`,
        {
          method: previous ? "PATCH" : "POST",
          headers: {
            "Content-Type": `multipart/related; boundary=${boundary}`,
            ...(etag ? { "If-Match": etag } : {}),
          },
          body,
        },
      );
      return convert(await response.json(), path);
    },
    async trash(entry) {
      if (
        entry.kind === "folder" &&
        (await listFiles(`trashed = false and '${entry.id}' in parents`)).length
      ) {
        throw new CloudConflictError("The cloud folder is not empty.");
      }
      const current = await metadata(entry.id);
      if (current.file.version !== entry.version || !current.etag) {
        throw new CloudConflictError("The cloud file changed before deletion.");
      }
      await request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
          entry.id,
        )}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "If-Match": current.etag,
          },
          body: JSON.stringify({ trashed: true }),
        },
      );
      directories.delete(entry.path);
    },
  };
};
