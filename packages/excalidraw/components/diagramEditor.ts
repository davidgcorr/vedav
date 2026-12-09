import type { AppClassProperties } from "../types";

const editors = new WeakMap<
  AppClassProperties,
  Map<string, () => Promise<void>>
>();

export const registerDiagramEditor = (
  app: AppClassProperties,
  groupId: string,
  flush: () => Promise<void>,
) => {
  let groups = editors.get(app);
  if (!groups) {
    groups = new Map();
    editors.set(app, groups);
  }
  groups.set(groupId, flush);
  return () => {
    if (groups.get(groupId) === flush) {
      groups.delete(groupId);
    }
  };
};

export const flushDiagramEditor = (app: AppClassProperties, groupId: string) =>
  editors.get(app)?.get(groupId)?.() ?? Promise.resolve();
