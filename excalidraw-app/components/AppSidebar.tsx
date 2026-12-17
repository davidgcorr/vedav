import { useImperativeHandle } from "react";

import { DefaultSidebar, Sidebar } from "@excalidraw/excalidraw";
import { LoadIcon, codeIcon } from "@excalidraw/excalidraw/components/icons";
import { t } from "@excalidraw/excalidraw/i18n";

import { useMcpConnection } from "../mcp/useMcpConnection";
import { McpConnectionPanel } from "../mcp/McpConnectionPanel";

import { DrawingStoragePanel } from "./DrawingStoragePanel";
import { useCloudSync } from "./useCloudSync";
import { useDrawingWorkspace } from "./useDrawingWorkspace";

import type { Ref } from "react";
import type { DrawingWorkspaceController } from "./useDrawingWorkspace";

export const AppSidebar = ({
  storageRef,
}: {
  storageRef?: Ref<DrawingWorkspaceController>;
}) => {
  const storage = useDrawingWorkspace();
  const cloud = useCloudSync(storage);
  const mcp = useMcpConnection(storage.activeId);
  useImperativeHandle(storageRef, () => storage);
  return (
    <>
      <DefaultSidebar.Trigger
        tab="storage"
        icon={LoadIcon}
        title={t("storage.title")}
      />
      <DefaultSidebar customTabsFirst>
        <DefaultSidebar.TabTriggers>
          <Sidebar.TabTrigger
            tab="storage"
            title={t("storage.title")}
            aria-label={t("storage.title")}
          >
            {LoadIcon}
          </Sidebar.TabTrigger>
          <Sidebar.TabTrigger
            tab="mcp"
            title={t("mcp.title")}
            aria-label={t("mcp.title")}
          >
            {codeIcon}
          </Sidebar.TabTrigger>
        </DefaultSidebar.TabTriggers>
        <Sidebar.Tab tab="mcp">
          <McpConnectionPanel connection={mcp} />
        </Sidebar.Tab>
        <Sidebar.Tab tab="storage">
          <DrawingStoragePanel storage={storage} cloud={cloud} />
        </Sidebar.Tab>
      </DefaultSidebar>
    </>
  );
};
