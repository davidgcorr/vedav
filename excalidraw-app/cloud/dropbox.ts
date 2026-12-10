import {
  baseName,
  CloudConflictError,
  cloudResponse,
  parentPath,
  validCloudPath,
} from "./types";

import type { CloudAdapter, CloudEntry } from "./types";

type DropboxEntry = {
  ".tag": string;
  id: string;
  path_display: string;
  rev?: string;
};
const apiArg = (value: unknown) =>
  JSON.stringify(value).replace(
    /[\u007f-\uffff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
const dropboxResponse = async (response: Response) => {
  if ([400, 401, 403].includes(response.status)) {
    // Dropbox reports missing scopes in both JSON and plain-text responses.
    // Only show scopes from this fixed list, never the provider's raw payload.
    const body = await response.clone().text();
    const missingScope =
      body.includes("missing_scope") ||
      body.includes("does not have the required scope");
    if (missingScope) {
      const scope = [
        "account_info.read",
        "files.metadata.read",
        "files.content.read",
        "files.content.write",
      ].find((scope) => body.includes(scope));
      throw new Error(
        `Dropbox permission is missing${
          scope ? ` (${scope})` : ""
        }. Enable it in the Dropbox App Console Permissions tab and click Submit, then disconnect and reconnect Dropbox. Your local drawings are safe.`,
      );
    }
  }
  return cloudResponse(response);
};
export const createDropboxAdapter = async (
  token: string,
  fetcher: typeof fetch,
): Promise<CloudAdapter> => {
  const rpc = async (route: string, body?: unknown) => {
    const response = await dropboxResponse(
      await fetcher(`https://api.dropboxapi.com/2/${route}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body ?? null),
      }),
    );
    return response.json();
  };
  const account = await rpc("users/get_current_account");
  if (typeof account.account_id !== "string") {
    throw new Error("Dropbox did not identify the connected account.");
  }
  const root = "/VeDav";
  const directories = new Map<string, CloudEntry>();
  const convert = (entry: DropboxEntry): CloudEntry => ({
    id: entry.id,
    path: entry.path_display.slice(root.length + 1),
    kind: entry[".tag"] === "folder" ? "folder" : "drawing",
    version: entry.rev ?? entry.id,
  });
  const mkdir = async (path: string): Promise<CloudEntry> => {
    if (directories.has(path)) {
      return directories.get(path)!;
    }
    if (path && parentPath(path)) {
      await mkdir(parentPath(path));
    }
    let entry: DropboxEntry;
    try {
      entry = (
        await rpc("files/create_folder_v2", {
          path: path ? `${root}/${path}` : root,
          autorename: false,
        })
      ).metadata;
    } catch (error) {
      if (!(error instanceof CloudConflictError)) {
        throw error;
      }
      entry = await rpc("files/get_metadata", {
        path: path ? `${root}/${path}` : root,
      });
      if (entry[".tag"] !== "folder") {
        throw new Error("A file is blocking the VeDav cloud folder.");
      }
    }
    const folder = { ...convert(entry), path };
    directories.set(path, folder);
    return folder;
  };
  await mkdir("");
  return {
    provider: "dropbox",
    accountId: account.account_id,
    async list() {
      const entries: CloudEntry[] = [];
      directories.clear();
      let page = await rpc("files/list_folder", {
        path: root,
        recursive: true,
        include_deleted: false,
      });
      for (;;) {
        for (const raw of page.entries as DropboxEntry[]) {
          if (
            raw[".tag"] !== "folder" &&
            !/\.excalidraw$/i.test(baseName(raw.path_display))
          ) {
            continue;
          }
          const entry = convert(raw);
          if (!validCloudPath(entry.path)) {
            continue;
          }
          entries.push(entry);
          if (entry.kind === "folder") {
            directories.set(entry.path, entry);
          }
        }
        if (!page.has_more) {
          return entries;
        }
        page = await rpc("files/list_folder/continue", { cursor: page.cursor });
      }
    },
    async read(entry) {
      const response = await dropboxResponse(
        await fetcher("https://content.dropboxapi.com/2/files/download", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Dropbox-API-Arg": apiArg({ path: entry.id }),
          },
        }),
      );
      const metadata = response.headers.get("Dropbox-API-Result");
      if (metadata && JSON.parse(metadata).rev !== entry.version) {
        throw new CloudConflictError(
          "Dropbox changed during download. Sync again.",
        );
      }
      return response.text();
    },
    mkdir,
    async write(path, content, previous) {
      await mkdir(parentPath(path));
      const response = await dropboxResponse(
        await fetcher("https://content.dropboxapi.com/2/files/upload", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/octet-stream",
            "Dropbox-API-Arg": apiArg({
              path: `${root}/${path}`,
              mode: previous
                ? { ".tag": "update", update: previous.version }
                : { ".tag": "add" },
              autorename: false,
              strict_conflict: true,
              mute: true,
            }),
          },
          body: content,
        }),
      );
      return convert(await response.json());
    },
    async trash(entry) {
      // Files use parent_rev to reject deletions after another device edits them.
      if (entry.kind === "folder") {
        const page = await rpc("files/list_folder", { path: entry.id });
        if (page.entries.length) {
          throw new CloudConflictError("The cloud folder is not empty.");
        }
      }
      await rpc("files/delete_v2", {
        path: entry.id,
        ...(entry.kind === "drawing" ? { parent_rev: entry.version } : {}),
      });
      directories.delete(entry.path);
    },
  };
};
