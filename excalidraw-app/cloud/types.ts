export type CloudProvider = "google" | "dropbox";
export type CloudEntry = {
  id: string;
  path: string;
  kind: "folder" | "drawing";
  version: string;
};
export type CloudFile = CloudEntry & { content: string };
export type CloudSession = { token: string; expiresAt: number };
export type CloudAdapter = {
  provider: CloudProvider;
  accountId: string;
  list: () => Promise<CloudEntry[]>;
  read: (entry: CloudEntry) => Promise<string>;
  mkdir: (path: string) => Promise<CloudEntry>;
  write: (
    path: string,
    content: string,
    previous?: CloudEntry,
  ) => Promise<CloudEntry>;
  trash: (entry: CloudEntry) => Promise<void>;
};
export type SyncBaseline = Record<
  string,
  { hash: string; remoteId: string; version: string; kind: CloudEntry["kind"] }
>;
export class CloudAuthError extends Error {}
export class CloudConflictError extends Error {}

export const cloudResponse = async (response: Response) => {
  if (response.status === 401) {
    throw new CloudAuthError("Please reconnect your cloud account.");
  }
  if (response.status === 409 || response.status === 412) {
    throw new CloudConflictError(
      "The cloud file changed during synchronization.",
    );
  }
  if (!response.ok) {
    // Never echo provider payloads, which may contain credentials or private data.
    throw new Error(
      response.status === 429
        ? "Cloud sync is rate limited. Try again shortly."
        : `Cloud request failed (${response.status}). Your local drawings are safe.`,
    );
  }
  return response;
};

export const parentPath = (path: string) =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const validCloudPath = (path: string) =>
  !!path &&
  path
    .split("/")
    .every(
      (part) =>
        part.trim() &&
        part !== "." &&
        part !== ".." &&
        !Array.from(part).some(
          (char) => char === "\\" || char.charCodeAt(0) < 32,
        ),
    );
