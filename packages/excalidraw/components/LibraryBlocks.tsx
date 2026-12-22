import { randomId } from "@excalidraw/common";
import { convertToExcalidrawElements } from "@excalidraw/element";

import { actionInsertCode, actionInsertTerminal } from "../actions/actionCode";
import { t } from "../i18n";

import { AgentWorkflowPicker } from "./AgentWorkflow/AgentWorkflowPicker";
import { BlockSymbol, symbolSkeletons } from "./LibraryBlocks/symbols";
import { useApp, useExcalidrawActionManager } from "./App";
import { insertFlowchart } from "./ShapePresets/flowchart";
import { codeIcon, ArrowIcon } from "./icons";

import "./LibraryBlocks.scss";

const cloudBlocks = ["server", "database", "storage", "api"] as const;

export const LibraryBlocks = () => {
  const app = useApp();
  const actionManager = useExcalidrawActionManager();
  const disabled =
    app.state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null;

  const insertCloudBlock = (kind: typeof cloudBlocks[number]) => {
    if (disabled) {
      return;
    }
    const groupId = randomId();
    app.onInsertElements(
      convertToExcalidrawElements(
        [
          {
            type: "rectangle",
            x: 0,
            y: 0,
            width: 200,
            height: 180,
            groupIds: [groupId],
            roundness: { type: 3 },
            strokeColor: "#1971c2",
            backgroundColor: "#e7f5ff",
            fillStyle: "solid",
            roughness: 0,
            strokeWidth: 1.5,
            label: {
              text: t(`libraryBlocks.${kind}`),
              fontSize: 20,
              fontFamily: app.state.currentItemFontFamily,
              verticalAlign: "bottom",
            },
          },
          ...symbolSkeletons(kind, 68, 20, 64, groupId, "#1971c2"),
        ],
        { renderEnvironment: app.renderEnvironment },
      ),
    );
    app.focusContainer();
  };

  return (
    <div className="library-blocks">
      <details open>
        <summary>{t("libraryBlocks.ai")}</summary>
        <AgentWorkflowPicker app={app} onInsert={() => app.focusContainer()} />
      </details>
      <details>
        <summary>{t("libraryBlocks.programming")}</summary>
        <div className="library-blocks__grid">
          {(
            [
              [actionInsertCode, "code.block"],
              [actionInsertTerminal, "code.terminal"],
            ] as const
          ).map(([action, label]) => (
            <button
              key={label}
              type="button"
              disabled={disabled}
              onClick={() => {
                void actionManager.executeAction(action);
              }}
            >
              {codeIcon}
              <span>{t(label)}</span>
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>{t("libraryBlocks.cloud")}</summary>
        <div className="library-blocks__grid library-blocks__grid--cloud">
          {cloudBlocks.map((kind) => (
            <button
              key={kind}
              type="button"
              disabled={disabled}
              onClick={() => insertCloudBlock(kind)}
            >
              <BlockSymbol kind={kind} />
              <span>{t(`libraryBlocks.${kind}`)}</span>
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>{t("libraryBlocks.diagrams")}</summary>
        <div className="library-blocks__grid">
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              insertFlowchart(app);
              app.focusContainer();
            }}
          >
            {ArrowIcon}
            <span>{t("shapePresets.flowchart")}</span>
          </button>
        </div>
      </details>
    </div>
  );
};
