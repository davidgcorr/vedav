import { useImperativeHandle } from "react";

import { DefaultSidebar, Sidebar } from "@excalidraw/excalidraw";
import { LoadIcon } from "@excalidraw/excalidraw/components/icons";
import { t } from "@excalidraw/excalidraw/i18n";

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
        </DefaultSidebar.TabTriggers>
        <Sidebar.Tab tab="storage">
          <DrawingStoragePanel storage={storage} cloud={cloud} />
        </Sidebar.Tab>
      </DefaultSidebar>
    </>
  );
};
