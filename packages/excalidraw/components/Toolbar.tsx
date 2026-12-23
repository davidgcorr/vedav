import clsx from "clsx";

import { useState } from "react";

import { KEYS } from "@excalidraw/common";

import { actionInsertDataTable } from "../actions/actionDataTable";

import { useTunnels } from "../context/tunnels";
import { t } from "../i18n";

import { useToolbarOverflow } from "./useToolbarOverflow";

import { EngineeringToggle } from "./Engineering/Engineering";

import { ShapePresets } from "./ShapePresets/ShapePresets";

import {
  useEditorInterface,
  useStylesPanelMode,
  useExcalidrawActionManager,
} from "./App";
import { HintViewer } from "./HintViewer";
import { Island } from "./Island";
import { LockButton } from "./LockButton";
import { PenModeButton } from "./PenModeButton";
import Stack from "./Stack";
import DropdownMenu from "./dropdownMenu/DropdownMenu";
import {
  drawShapeToolIcon,
  EmbedIcon,
  frameToolIcon,
  ImageIcon,
  LassoIcon,
  laserPointerToolIcon,
  bucketFillIcon,
  MagicIcon,
  mermaidLogoIcon,
  DotsIcon,
  measurementIcon,
  dataTableIcon,
} from "./icons";
import {
  TOOLS,
  TriangleToolButton,
  SculptToolButton,
  ArrowToolButton,
  DiamondToolButton,
  EllipseToolButton,
  EraserToolButton,
  FreedrawToolPopover,
  FreedrawToolButton,
  getToolShortcut,
  HandToolButton,
  isToolButtonDisabled,
  LassoToolButton,
  LineToolButton,
  RectangleToolButton,
  SelectionToolButton,
  SelectionToolPopover,
  StickyNoteToolButton,
  TextToolButton,
} from "./Tools";

import type {
  AppClassProperties,
  AppProps,
  AppState,
  UIAppState,
} from "../types";

const secondaryTools = [
  "hand",
  "triangle",
  "sculpt",
  "stickynote",
  "eraser",
] as const;

const adaptiveNativeTools = [
  "line",
  "diamond",
  "ellipse",
  "freedraw",
  "text",
  "rectangle",
  "arrow",
] as const;
const adaptiveCategories = ["code", "flows", "architecture", "maths"] as const;

const ExtraToolsDropdown = ({
  app,
  activeTool,
  setAppState,
  UIOptions,
  overflowTools = false,
  hiddenTools,
}: {
  app: AppClassProperties;
  activeTool: UIAppState["activeTool"];
  setAppState: React.Component<any, AppState>["setState"];
  UIOptions: AppProps["UIOptions"];
  overflowTools?: boolean;
  hiddenTools: ReadonlySet<string>;
}) => {
  const [isExtraToolsMenuOpen, setIsExtraToolsMenuOpen] = useState(false);
  const isFullStylesPanel = useStylesPanelMode() === "full";
  const { TTDDialogTriggerTunnel } = useTunnels();
  const actionManager = useExcalidrawActionManager();
  const secondarySelected = [
    ...(overflowTools ? secondaryTools : []),
    ...adaptiveNativeTools.filter((type) => hiddenTools.has(type)),
  ].find((type) => type === activeTool.type);

  const measurementSelected =
    activeTool.type === "custom" && activeTool.customType === "measurement";
  const imageToolSelected = activeTool.type === "image";
  const frameToolSelected = activeTool.type === "frame";
  const drawShapeToolSelected = activeTool.type === "autoshape";
  const laserToolSelected = activeTool.type === "laser";
  const bucketFillToolSelected = activeTool.type === "bucketfill";
  const lassoToolSelected =
    isFullStylesPanel &&
    activeTool.type === "lasso" &&
    app.state.preferredSelectionTool.type !== "lasso";
  const embeddableToolSelected = activeTool.type === "embeddable";

  return (
    <DropdownMenu open={isExtraToolsMenuOpen}>
      <DropdownMenu.Trigger
        className={clsx("App-toolbar__extra-tools-trigger", {
          "App-toolbar__extra-tools-trigger--selected":
            !!secondarySelected ||
            measurementSelected ||
            imageToolSelected ||
            frameToolSelected ||
            embeddableToolSelected ||
            (isFullStylesPanel && drawShapeToolSelected) ||
            lassoToolSelected ||
            bucketFillToolSelected ||
            // in collab we're already highlighting the laser button
            // outside toolbar, so let's not highlight extra-tools button
            // on top of it
            (laserToolSelected && !app.props.isCollaborating),
        })}
        onToggle={() => {
          setIsExtraToolsMenuOpen(!isExtraToolsMenuOpen);
          setAppState({ openMenu: null, openPopup: null });
        }}
        title={t("toolBar.extraTools")}
      >
        {secondarySelected
          ? TOOLS[secondarySelected].icon
          : measurementSelected
          ? measurementIcon
          : imageToolSelected
          ? ImageIcon
          : frameToolSelected
          ? frameToolIcon
          : embeddableToolSelected
          ? EmbedIcon
          : isFullStylesPanel && drawShapeToolSelected
          ? drawShapeToolIcon
          : laserToolSelected && !app.props.isCollaborating
          ? laserPointerToolIcon
          : lassoToolSelected
          ? LassoIcon
          : bucketFillToolSelected
          ? bucketFillIcon
          : DotsIcon}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content
        onClickOutside={() => setIsExtraToolsMenuOpen(false)}
        onSelect={() => setIsExtraToolsMenuOpen(false)}
        className="App-toolbar__extra-tools-dropdown"
      >
        {adaptiveNativeTools
          .filter((type) => hiddenTools.has(type))
          .map((type) => (
            <DropdownMenu.Item
              key={type}
              icon={<>{TOOLS[type].icon}</>}
              shortcut={getToolShortcut(type)}
              selected={activeTool.type === type}
              disabled={isToolButtonDisabled(app, type)}
              data-testid={`overflow-${type}`}
              onSelect={() => app.setActiveTool({ type })}
            >
              {t(`toolBar.${type}`)}
            </DropdownMenu.Item>
          ))}
        {adaptiveCategories.some((category) => hiddenTools.has(category)) && (
          <div
            className="App-toolbar__overflow-categories"
            data-testid="overflow-categories"
            onClick={(event) => {
              if (
                (event.target as Element).closest(
                  ".shape-presets__elements button, .shape-presets__existing button",
                )
              ) {
                setIsExtraToolsMenuOpen(false);
              }
            }}
          >
            {adaptiveCategories
              .filter((category) => hiddenTools.has(category))
              .map((category) => (
                <ShapePresets key={category} app={app} category={category} />
              ))}
          </div>
        )}
        {overflowTools && (
          <>
            {secondaryTools.map((type) => (
              <DropdownMenu.Item
                key={type}
                icon={<>{TOOLS[type].icon}</>}
                shortcut={getToolShortcut(type)}
                selected={activeTool.type === type}
                disabled={isToolButtonDisabled(app, type)}
                data-testid={`overflow-${type}`}
                onSelect={() => app.setActiveTool({ type })}
              >
                {t(`toolBar.${type}`)}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Item
              icon={dataTableIcon}
              shortcut="T"
              disabled={
                !app.isInteractionEnabled() ||
                app.state.viewModeEnabled ||
                app.props.activeTool != null
              }
              data-testid="overflow-data-table"
              onSelect={() =>
                void actionManager.executeAction(actionInsertDataTable, "ui")
              }
            >
              {t("labels.insertDataTable")}
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
          </>
        )}
        <DropdownMenu.Item
          onSelect={() =>
            app.setActiveTool({ type: "custom", customType: "measurement" })
          }
          icon={measurementIcon}
          data-testid="toolbar-measurement"
          selected={measurementSelected}
          disabled={isToolButtonDisabled(app, "custom")}
        >
          {t("measurement.tool")}
        </DropdownMenu.Item>
        {UIOptions.tools?.image !== false && (
          <DropdownMenu.Item
            onSelect={() => app.setActiveTool({ type: "image" })}
            icon={ImageIcon}
            shortcut={KEYS["9"]}
            data-testid="toolbar-image"
            selected={imageToolSelected}
            disabled={isToolButtonDisabled(app, "image")}
          >
            {t("toolBar.image")}
          </DropdownMenu.Item>
        )}
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "frame" })}
          icon={frameToolIcon}
          shortcut={KEYS.F.toLocaleUpperCase()}
          data-testid="toolbar-frame"
          selected={frameToolSelected}
          disabled={isToolButtonDisabled(app, "frame")}
        >
          {t("toolBar.frame")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "embeddable" })}
          icon={EmbedIcon}
          data-testid="toolbar-embeddable"
          selected={embeddableToolSelected}
          disabled={isToolButtonDisabled(app, "embeddable")}
        >
          {t("toolBar.embeddable")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "autoshape" })}
          icon={drawShapeToolIcon}
          shortcut={getToolShortcut("autoshape")}
          data-testid="toolbar-autoshape"
          selected={drawShapeToolSelected}
          disabled={isToolButtonDisabled(app, "autoshape")}
        >
          {t("toolBar.autoshape")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "laser" })}
          icon={laserPointerToolIcon}
          data-testid="toolbar-laser"
          selected={laserToolSelected}
          shortcut={KEYS.K.toLocaleUpperCase()}
          disabled={isToolButtonDisabled(app, "laser")}
        >
          {t("toolBar.laser")}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          onSelect={() => app.setActiveTool({ type: "bucketfill" })}
          icon={bucketFillIcon}
          data-testid="toolbar-bucketfill"
          selected={bucketFillToolSelected}
          shortcut={KEYS.B.toLocaleUpperCase()}
          disabled={isToolButtonDisabled(app, "bucketfill")}
        >
          {t("toolBar.bucketfill")}
        </DropdownMenu.Item>
        {isFullStylesPanel && (
          <DropdownMenu.Item
            onSelect={() => app.setActiveTool({ type: "lasso" })}
            icon={LassoIcon}
            data-testid="toolbar-lasso"
            selected={lassoToolSelected}
            disabled={isToolButtonDisabled(app, "lasso")}
          >
            {t("toolBar.lasso")}
          </DropdownMenu.Item>
        )}
        <div style={{ margin: "6px 0", fontSize: 14, fontWeight: 600 }}>
          Generate
        </div>
        {app.props.aiEnabled !== false && <TTDDialogTriggerTunnel.Out />}
        <DropdownMenu.Item
          onSelect={() => app.setOpenDialog({ name: "ttd", tab: "mermaid" })}
          icon={mermaidLogoIcon}
          data-testid="toolbar-embeddable"
        >
          {t("toolBar.mermaidToExcalidraw")}
        </DropdownMenu.Item>
        {app.props.aiEnabled !== false && app.plugins.diagramToCode && (
          <DropdownMenu.Item
            onSelect={() => app.onMagicframeToolSelect()}
            icon={MagicIcon}
            data-testid="toolbar-magicframe"
            badge={<DropdownMenu.Item.Badge>AI</DropdownMenu.Item.Badge>}
            disabled={isToolButtonDisabled(app, "magicframe")}
          >
            {t("toolBar.magicframe")}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** the main (desktop/tablet) toolbar island */
export const Toolbar = ({
  app,
  appState,
  setAppState,
  UIOptions,
  onPenModeToggle,
  onLockToggle,
  heading,
  overflowTools = false,
  fitSingleRow = false,
}: {
  app: AppClassProperties;
  appState: UIAppState;
  setAppState: React.Component<any, AppState>["setState"];
  UIOptions: AppProps["UIOptions"];
  onPenModeToggle: AppClassProperties["togglePenMode"];
  onLockToggle: () => void;
  heading: React.ReactNode;
  overflowTools?: boolean;
  fitSingleRow?: boolean;
}) => {
  const editorInterface = useEditorInterface();
  const isCompactStylesPanel = useStylesPanelMode() === "compact";

  const activeTool = appState.activeTool;
  const toolProps = { app, activeTool };
  const actionManager = useExcalidrawActionManager();
  const { islandRef, rowRef, hiddenTools } = useToolbarOverflow(
    app.ownerWindow,
    fitSingleRow,
    `${overflowTools}:${isCompactStylesPanel}`,
  );
  const adaptive = (id: string, child: React.ReactNode) => (
    <span
      className="App-toolbar__adaptive-tool"
      data-overflow-tool={id}
      data-toolbar-overflowed={hiddenTools.has(id) ? true : undefined}
      hidden={hiddenTools.has(id)}
    >
      {child}
    </span>
  );

  return (
    <Island
      ref={islandRef}
      padding={1}
      className={clsx("App-toolbar", {
        "zen-mode": appState.zenModeEnabled,
        "App-toolbar--compact": isCompactStylesPanel,
      })}
      data-viewport-ui="top"
    >
      <HintViewer
        appState={appState}
        isMobile={editorInterface.formFactor === "phone"}
        editorInterface={editorInterface}
        app={app}
      />
      {heading}
      <Stack.Row ref={rowRef} gap={isCompactStylesPanel ? 0.5 : 1}>
        {/* in compact UI the pen mode button is rendered as a separate
            floating button below the compact actions menu */}
        {!isCompactStylesPanel && (
          <PenModeButton
            checked={appState.penMode}
            onChange={() => onPenModeToggle(null)}
            title={t("toolBar.penMode")}
            penDetected={appState.penDetected}
          />
        )}
        {app.props.activeTool == null && (
          <>
            <LockButton
              checked={appState.activeTool.locked}
              onChange={onLockToggle}
              title={t("toolBar.lock")}
              // the active tool — including its lock state — is host-controlled
              disabled={app.props.activeTool != null}
            />

            <div
              className="App-toolbar__divider"
              style={{ marginRight: "0.25rem" }}
            />
          </>
        )}

        <span className="App-toolbar__secondary">
          <HandToolButton {...toolProps} hideKeyBinding />
        </span>
        {isCompactStylesPanel ? (
          <SelectionToolPopover {...toolProps} setAppState={setAppState} />
        ) : appState.preferredSelectionTool.type === "lasso" ? (
          <LassoToolButton {...toolProps} />
        ) : (
          <SelectionToolButton {...toolProps} />
        )}
        {adaptive("rectangle", <RectangleToolButton {...toolProps} />)}
        {adaptive("diamond", <DiamondToolButton {...toolProps} />)}
        <span className="App-toolbar__secondary">
          <TriangleToolButton {...toolProps} />
        </span>
        <span className="App-toolbar__secondary">
          <SculptToolButton {...toolProps} />
        </span>
        {adaptive("ellipse", <EllipseToolButton {...toolProps} />)}
        {adaptive("arrow", <ArrowToolButton {...toolProps} />)}
        {adaptive("line", <LineToolButton {...toolProps} />)}
        {adaptive(
          "freedraw",
          isCompactStylesPanel ? (
            <FreedrawToolPopover {...toolProps} />
          ) : (
            <FreedrawToolButton {...toolProps} />
          ),
        )}
        {adaptive("text", <TextToolButton {...toolProps} />)}
        <span className="App-toolbar__secondary">
          <StickyNoteToolButton {...toolProps} />
        </span>
        <span className="App-toolbar__secondary">
          <EraserToolButton {...toolProps} />
        </span>
        {adaptive("maths", <ShapePresets app={app} category="maths" />)}
        {adaptive(
          "architecture",
          <ShapePresets app={app} category="architecture" />,
        )}
        {adaptive("flows", <ShapePresets app={app} category="flows" />)}
        {adaptive("code", <ShapePresets app={app} category="code" />)}

        <span className="App-toolbar__secondary">
          {actionManager.renderAction("insertDataTable")}
        </span>

        <div
          className="App-toolbar__divider"
          style={{ marginLeft: "0.25rem" }}
        />

        <EngineeringToggle />
        <ExtraToolsDropdown
          app={app}
          activeTool={activeTool}
          setAppState={setAppState}
          UIOptions={UIOptions}
          overflowTools={overflowTools}
          hiddenTools={hiddenTools}
        />
      </Stack.Row>
    </Island>
  );
};
