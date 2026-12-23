import { useEffect, useState } from "react";
import { strToU8, zipSync } from "fflate";

import { t } from "../../i18n";
import { useUIAppState } from "../../context/ui-appState";
import { useApp, useExcalidrawElements } from "../App";
import { frameworkIcons } from "../AgentWorkflow/icons";
import { BlockSymbol } from "../LibraryBlocks/symbols";
import { Dialog } from "../Dialog";

import {
  arrangeProject,
  blockDefinitions,
  blockKinds,
  stageAppearance,
  stages,
  defaultProject,
  newBlock,
  validateProject,
} from "./model";
import {
  applyProject,
  engineeringData,
  insertProject,
  projectRoots,
  readProject,
  selectedProjectId,
} from "./scene";
import { compileProject, parseSource } from "./compiler";

import "./Engineering.scss";

import type {
  EngineeringBlock,
  EngineeringProject,
  BlockKind,
  Stage,
  Value,
} from "./model";

const openInspector = (app: ReturnType<typeof useApp>) => {
  app.setAppState({ openSidebar: { name: "default", tab: "engineering" } });
};
export const EngineeringToggle = () => {
  const app = useApp();
  const state = useUIAppState();
  return (
    <button
      type="button"
      className={`engineering-toggle${
        state.engineeringMode ? " engineering-toggle--on" : ""
      }`}
      role="switch"
      aria-checked={state.engineeringMode}
      aria-label={t("engineering.mode")}
      title={t("engineering.mode")}
      onClick={() =>
        app.setAppState({
          engineeringMode: !state.engineeringMode,
          openSidebar:
            state.engineeringMode && state.openSidebar?.tab === "engineering"
              ? null
              : state.openSidebar,
        })
      }
    >
      <span className="engineering-toggle__icon">
        <BlockSymbol kind="tool" />
      </span>
      <span className="engineering-toggle__track">
        <span />
      </span>
    </button>
  );
};
export const EngineeringBar = () => {
  const app = useApp();
  const state = useUIAppState();
  const elements = useExcalidrawElements();
  const [error, setError] = useState("");
  const roots = projectRoots(elements);
  const selected =
    selectedProjectId(app) ??
    (roots.length === 1 ? engineeringData(roots[0])!.projectId : null);
  const disabled =
    state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null;
  const run = (action: () => void) => {
    try {
      action();
      setError("");
    } catch (error) {
      setError((error as Error).message);
    }
  };
  const selectionKey = Object.keys(state.selectedElementIds)
    .filter((id) => state.selectedElementIds[id])
    .join(":");
  useEffect(() => {
    if (state.engineeringMode && selectedProjectId(app)) {
      openInspector(app);
    }
  }, [app, state.engineeringMode, selectionKey]);
  if (!state.engineeringMode) {
    return null;
  }
  return (
    <div
      className="engineering-bar"
      data-prevent-outside-click
      data-viewport-ui="top"
      aria-label={t("engineering.mode")}
    >
      <div
        role="toolbar"
        aria-label={t("engineering.tools")}
        className="engineering-bar__tools"
      >
        <span className="engineering-bar__title">{t("engineering.title")}</span>
        {(["pi", "opencode"] as const).map((runtime) => (
          <button
            type="button"
            key={runtime}
            className={`engineering-bar__runtime engineering-bar__runtime--${runtime}`}
            disabled={disabled}
            onClick={() =>
              run(() => {
                insertProject(app, defaultProject(runtime));
                openInspector(app);
              })
            }
            title={t("engineering.newLoop", {
              runtime: runtime === "pi" ? "Pi" : "OpenCode",
            })}
          >
            {frameworkIcons[runtime]}
            <span>{runtime === "pi" ? "Pi" : "OpenCode"}</span>
          </button>
        ))}
        <span className="engineering-bar__divider" />
        {blockKinds.map((kind) => (
          <button
            type="button"
            key={kind}
            disabled={disabled || !selected}
            title={t(`engineering.${kind}`)}
            aria-label={t("engineering.addBlock", {
              block: t(`engineering.${kind}`),
            })}
            onClick={() =>
              run(() => {
                const project = readProject(
                  app.scene.getNonDeletedElements(),
                  selected!,
                );
                const block = newBlock(project, kind);
                applyProject(
                  app,
                  { ...project, blocks: [...project.blocks, block] },
                  selected!,
                );
                const node = app.scene
                  .getNonDeletedElements()
                  .find(
                    (element) =>
                      engineeringData(element)?.role === "block" &&
                      engineeringData(element)?.blockId === block.id &&
                      engineeringData(element)?.projectId === selected,
                  );
                if (node) {
                  app.setAppState({
                    selectedElementIds: { [node.id]: true },
                    selectedGroupIds: {},
                  });
                }
                openInspector(app);
              })
            }
          >
            <BlockSymbol kind={blockDefinitions[kind].symbol} />
            <span>{t(`engineering.${kind}`)}</span>
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || !selected}
          onClick={() =>
            run(() => {
              const project = readProject(
                app.scene.getNonDeletedElements(),
                selected!,
              );
              const arranged = applyProject(
                app,
                arrangeProject(project),
                selected!,
              );
              app.api.setViewport({
                target: arranged,
                fit: "scale-down",
                offsets: { ui: true },
                animation: false,
              });
              openInspector(app);
            })
          }
        >
          <BlockSymbol kind="state" />
          <span>{t("engineering.arrange")}</span>
        </button>
        <button type="button" onClick={() => openInspector(app)}>
          <BlockSymbol kind="tool" />
          <span>{t("engineering.inspector")}</span>
        </button>
      </div>
      {error && (
        <div role="alert" className="engineering-error">
          {error}
        </div>
      )}
    </div>
  );
};
const SourceDialog = ({
  project,
  onClose,
  onApply,
}: {
  project: EngineeringProject | null;
  onClose: () => void;
  onApply: (project: EngineeringProject) => void;
}) => {
  const app = useApp();
  const files = project ? compileProject(project) : {};
  const [path, setPath] = useState("engineering.agent.json");
  const [source, setSource] = useState(files[path] ?? "");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const editable = path === "engineering.agent.json" || path.endsWith(".ts");
  return (
    <Dialog
      title={t("engineering.source")}
      size="wide"
      onCloseRequest={onClose}
      className="engineering-source"
    >
      <p>{t("engineering.sourceHelp")}</p>
      <label>
        {t("engineering.file")}
        <select
          value={path}
          onChange={(event) => {
            setDrafts((drafts) => ({ ...drafts, [path]: source }));
            setPath(event.target.value);
            setSource(
              drafts[event.target.value] ?? files[event.target.value] ?? "",
            );
            setError("");
          }}
        >
          <option value="engineering.agent.json">engineering.agent.json</option>
          {path === "import.ts" && (
            <option value="import.ts">Imported TypeScript</option>
          )}
          {Object.keys(files)
            .filter((file) => file !== "engineering.agent.json")
            .map((file) => (
              <option key={file} value={file}>
                {file}
              </option>
            ))}
        </select>
      </label>
      <textarea
        aria-label={t("engineering.source")}
        spellCheck={false}
        value={source}
        readOnly={!editable}
        onChange={(event) => setSource(event.target.value)}
        onKeyDown={(event) => event.stopPropagation()}
      />
      <div className="engineering-source__actions">
        <button
          type="button"
          disabled={!editable || app.state.viewModeEnabled}
          onClick={() => {
            try {
              onApply(parseSource(source));
              onClose();
            } catch (error) {
              setError((error as Error).message);
            }
          }}
        >
          {t("engineering.applySource")}
        </button>
        <label className="engineering-file-input">
          {t("engineering.importSource")}
          <input
            type="file"
            accept=".json,.ts"
            onChange={async (event) => {
              try {
                const file = event.target.files?.[0];
                if (!file) {
                  return;
                }
                if (file.size > 2000000) {
                  throw new Error("Source exceeds 2 MB.");
                }
                setDrafts((drafts) => ({ ...drafts, [path]: source }));
                setSource(await file.text());
                setPath(
                  file.name.endsWith(".ts")
                    ? "import.ts"
                    : "engineering.agent.json",
                );
                setError("");
              } catch (error) {
                setError((error as Error).message);
              }
            }}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="engineering-error">
          {error}
        </p>
      )}
    </Dialog>
  );
};
const BlockEditor = ({
  block,
  onSave,
  onRemove,
}: {
  block: EngineeringBlock;
  onSave: (block: EngineeringBlock) => void;
  onRemove: () => void;
}) => {
  const [values, setValues] = useState(block.values);
  const [error, setError] = useState("");
  const set = (key: string, value: Value) =>
    setValues((values) => ({ ...values, [key]: value }));
  return (
    <form
      className="engineering-block-editor"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          onSave({ ...block, values });
          setError("");
        } catch (error) {
          setError((error as Error).message);
        }
      }}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h3>
        <BlockSymbol kind={blockDefinitions[block.kind].symbol} />
        {t(`engineering.${block.kind}`)}
      </h3>
      <p className="engineering-stage-target">
        {t(`engineering.${blockDefinitions[block.kind].stage}`)}
      </p>
      {blockDefinitions[block.kind].fields
        .filter(
          (field) =>
            block.kind !== "mcp" ||
            !["url", "command", "args"].includes(field.key) ||
            (values.transport === "http"
              ? field.key === "url"
              : field.key !== "url"),
        )
        .map((field) => (
          <label
            key={field.key}
            className={
              field.type === "boolean"
                ? "engineering-check"
                : "engineering-field"
            }
          >
            <span>{field.label}</span>
            {field.type === "boolean" ? (
              <input
                type="checkbox"
                checked={!!values[field.key]}
                onChange={(event) => set(field.key, event.target.checked)}
              />
            ) : field.type === "multiline" ? (
              <textarea
                value={String(values[field.key])}
                onChange={(event) => set(field.key, event.target.value)}
              />
            ) : field.type === "select" ? (
              <select
                value={String(values[field.key])}
                onChange={(event) => set(field.key, event.target.value)}
              >
                {field.options?.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            ) : (
              <input
                type={field.type}
                min={field.min}
                max={field.max}
                step={field.type === "number" ? 1 : undefined}
                value={
                  typeof values[field.key] === "number" &&
                  Number.isNaN(values[field.key])
                    ? ""
                    : String(values[field.key])
                }
                onChange={(event) =>
                  set(
                    field.key,
                    field.type === "number"
                      ? event.target.value === ""
                        ? NaN
                        : Number(event.target.value)
                      : event.target.value,
                  )
                }
              />
            )}
          </label>
        ))}
      {error && (
        <p role="alert" className="engineering-error">
          {error}
        </p>
      )}
      <div className="engineering-actions">
        <button type="submit">{t("engineering.saveBlock")}</button>
        <button type="button" onClick={onRemove}>
          {t("engineering.removeBlock")}
        </button>
      </div>
    </form>
  );
};
const LoopNavigator = ({
  project,
  active,
  onSelect,
}: {
  project: EngineeringProject;
  active: Stage;
  onSelect: (stage: Stage) => void;
}) => (
  <div
    className="engineering-loop-nav"
    role="group"
    aria-label={t("engineering.navigator")}
  >
    <svg viewBox="0 0 280 240" aria-hidden="true">
      <ellipse
        cx="140"
        cy="120"
        rx="92"
        ry="78"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {[0, 90, 180, 270].map((angle) => (
        <path
          key={angle}
          d="m204 60 8 2-1-8"
          transform={`rotate(${angle} 140 120)`}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
    <div
      className={`engineering-loop-nav__hub engineering-loop-nav__hub--${project.runtime}`}
    >
      {frameworkIcons[project.runtime]}
      <span>{project.runtime === "pi" ? "Pi" : "OpenCode"}</span>
    </div>
    {stages.map((stage, index) => {
      const count = project.blocks.filter(
        (block) => blockDefinitions[block.kind].stage === stage,
      ).length;
      return (
        <button
          type="button"
          key={stage}
          className={`engineering-loop-nav__stage engineering-loop-nav__stage--${stage}`}
          aria-label={t("engineering.focusStage", {
            stage: t(`engineering.${stage}`),
          })}
          aria-pressed={active === stage}
          style={
            {
              "--stage-color": stageAppearance[stage].color,
              "--stage-tint": stageAppearance[stage].tint,
            } as React.CSSProperties
          }
          onClick={() => onSelect(stage)}
        >
          <span className="engineering-loop-nav__number">0{index + 1}</span>
          <span>{stageAppearance[stage].title}</span>
          <small>
            {count} {count === 1 ? "policy" : "policies"}
          </small>
        </button>
      );
    })}
  </div>
);
export const EngineeringPanel = () => {
  const app = useApp();
  const state = useUIAppState();
  const elements = useExcalidrawElements();
  const roots = projectRoots(elements);
  const [chosen, setChosen] = useState<string | null>(null);
  const [chosenBlock, setChosenBlock] = useState<string | null>(null);
  const [phase, setPhase] = useState<Stage>("context");
  const [error, setError] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);
  const selected = selectedProjectId(app);
  const projectId =
    selected ??
    (chosen &&
    roots.some((element) => engineeringData(element)?.projectId === chosen)
      ? chosen
      : roots.length
      ? engineeringData(roots[0])!.projectId
      : null);
  let project: EngineeringProject | null = null;
  let projectError = "";
  try {
    if (projectId) {
      project = readProject(elements, projectId);
    }
  } catch (error) {
    projectError = (error as Error).message;
  }
  const blockIds = project?.blocks.map((block) => block.id).join(":") ?? "";
  useEffect(() => {
    const frame = app.ownerWindow.requestAnimationFrame(() => {
      const target = app.scene
        .getNonDeletedElements()
        .filter((element) => engineeringData(element)?.projectId === projectId);
      if (target.length) {
        app.api.setViewport({
          target,
          fit: "scale-down",
          offsets: { ui: true },
          animation: false,
        });
      }
    });
    return () => app.ownerWindow.cancelAnimationFrame(frame);
  }, [app, projectId, blockIds]);
  const selectedBlock = app.scene
    .getSelectedElements(app.state)
    .map((element) => engineeringData(element))
    .find(
      (data) => data?.projectId === projectId && data.role === "block",
    )?.blockId;
  const block = project?.blocks.find(
    (block) => block.id === (selectedBlock ?? chosenBlock),
  );
  const selectedStage = app.scene
    .getSelectedElements(app.state)
    .map((element) => engineeringData(element))
    .find((data) => data?.projectId === projectId && data.stage)?.stage;
  const activeStage =
    selectedStage ?? (block ? blockDefinitions[block.kind].stage : phase);
  const disabled =
    state.viewModeEnabled ||
    !app.isInteractionEnabled() ||
    app.props.activeTool != null;
  const run = (action: () => void) => {
    try {
      action();
      setError("");
    } catch (error) {
      setError((error as Error).message);
    }
  };
  const download = () => {
    if (!project) {
      return;
    }
    const files = compileProject(project);
    const bytes = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, content]) => [
          name,
          strToU8(content),
        ]),
      ),
    );
    const url = app.ownerWindow.URL.createObjectURL(
      new app.ownerWindow.Blob([bytes.buffer as ArrayBuffer], {
        type: "application/zip",
      }),
    );
    const link = app.ownerDocument.createElement("a");
    link.href = url;
    link.download = `${project.runtime}-engineering-agent.zip`;
    app.ownerDocument.body.appendChild(link);
    link.click();
    link.remove();
    app.ownerWindow.setTimeout(
      () => app.ownerWindow.URL.revokeObjectURL(url),
      1000,
    );
  };
  return (
    <div className="engineering-panel" data-testid="engineering-panel">
      <h2>{t("engineering.title")}</h2>
      <p>{t("engineering.intro")}</p>
      {roots.length > 0 && (
        <label className="engineering-field">
          <span>{t("engineering.project")}</span>
          <select
            value={projectId ?? ""}
            onChange={(event) => {
              setChosen(event.target.value);
              setChosenBlock(null);
              app.setAppState({ selectedElementIds: {}, selectedGroupIds: {} });
            }}
          >
            {roots.map((root) => (
              <option key={root.id} value={engineeringData(root)!.projectId}>
                {engineeringData(root)!.project!.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!project && !projectError && <p>{t("engineering.empty")}</p>}
      {projectError && (
        <p role="alert" className="engineering-error">
          {projectError}
        </p>
      )}
      {project && (
        <>
          <div className="engineering-runtime">
            {frameworkIcons[project.runtime]}
            {project.name}
            <span>{project.runtime === "pi" ? "Pi" : "OpenCode V2"}</span>
          </div>
          <LoopNavigator
            project={project}
            active={activeStage}
            onSelect={(stage) => {
              setPhase(stage);
              setChosenBlock(null);
              const element = elements.find(
                (element) =>
                  engineeringData(element)?.projectId === projectId &&
                  engineeringData(element)?.role === "stage" &&
                  engineeringData(element)?.stage === stage,
              );
              if (element) {
                const group = element.groupIds[0];
                const selected = elements.filter(
                  (item) => group && item.groupIds.includes(group),
                );
                app.setAppState({
                  selectedElementIds: Object.fromEntries(
                    selected.map((item) => [item.id, true]),
                  ),
                  selectedGroupIds: group ? { [group]: true } : {},
                });
                const target = elements.filter(
                  (item) =>
                    engineeringData(item)?.projectId === projectId &&
                    engineeringData(item)?.stage === stage &&
                    engineeringData(item)?.role !== "edge",
                );
                app.api.setViewport({
                  target,
                  fit: "scale-down",
                  offsets: { ui: true },
                  animation: false,
                });
              }
            }}
          />
          <details className="engineering-agent-settings">
            <summary>{t("engineering.agentSettings")}</summary>
            <ProjectEditor
              key={`${project.id}:${project.name}:${project.instructions}`}
              project={project}
              disabled={disabled}
              onSave={(value) => applyProject(app, value, projectId!)}
            />
          </details>
          <div className="engineering-actions">
            <button type="button" onClick={() => run(download)}>
              {t("engineering.download")}
            </button>
            <button type="button" onClick={() => setSourceOpen(true)}>
              {t("engineering.source")}
            </button>
          </div>
          <div className="engineering-step-heading">
            <span style={{ background: stageAppearance[activeStage].color }} />
            <div>
              <h3>{t(`engineering.${activeStage}`)}</h3>
              <p>{stageAppearance[activeStage].description}</p>
            </div>
          </div>
          <h3>{t("engineering.blocks")}</h3>
          <div className="engineering-block-list">
            {project.blocks
              .filter(
                (block) => blockDefinitions[block.kind].stage === activeStage,
              )
              .map((block) => (
                <button
                  key={block.id}
                  type="button"
                  aria-pressed={block.id === (selectedBlock ?? chosenBlock)}
                  onClick={() => {
                    setChosenBlock(block.id);
                    const node = elements.find(
                      (element) =>
                        engineeringData(element)?.projectId === projectId &&
                        engineeringData(element)?.role === "block" &&
                        engineeringData(element)?.blockId === block.id,
                    );
                    if (node) {
                      app.setAppState({
                        selectedElementIds: { [node.id]: true },
                        selectedGroupIds: {},
                      });
                    }
                  }}
                >
                  <BlockSymbol kind={blockDefinitions[block.kind].symbol} />
                  {t(`engineering.${block.kind}`)}
                  {block.values.name ? ` · ${block.values.name}` : ""}
                </button>
              ))}
          </div>
          <div className="engineering-add">
            <select
              aria-label={t("engineering.add")}
              disabled={disabled}
              value=""
              onChange={(event) =>
                run(() => {
                  const kind = event.target.value as BlockKind;
                  const added = newBlock(project!, kind);
                  applyProject(
                    app,
                    { ...project!, blocks: [...project!.blocks, added] },
                    projectId!,
                  );
                  setChosenBlock(added.id);
                  app.setAppState({
                    selectedElementIds: {},
                    selectedGroupIds: {},
                  });
                })
              }
            >
              <option value="" disabled>
                {t("engineering.add")}
              </option>
              {blockKinds
                .filter((kind) => blockDefinitions[kind].stage === activeStage)
                .map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`engineering.${kind}`)}
                  </option>
                ))}
            </select>
          </div>
          {block && !disabled && (
            <BlockEditor
              key={`${block.id}:${JSON.stringify(block.values)}`}
              block={block}
              onSave={(value) =>
                applyProject(
                  app,
                  {
                    ...project!,
                    blocks: project!.blocks.map((item) =>
                      item.id === value.id ? value : item,
                    ),
                  },
                  projectId!,
                )
              }
              onRemove={() =>
                run(() => {
                  applyProject(
                    app,
                    {
                      ...project!,
                      blocks: project!.blocks.filter(
                        (item) => item.id !== block.id,
                      ),
                    },
                    projectId!,
                  );
                  setChosenBlock(null);
                })
              }
            />
          )}
        </>
      )}
      <button type="button" onClick={() => setSourceOpen(true)}>
        {t("engineering.importSource")}
      </button>
      {error && (
        <p role="alert" className="engineering-error">
          {error}
        </p>
      )}
      {sourceOpen && (
        <SourceDialog
          project={project}
          onClose={() => setSourceOpen(false)}
          onApply={(source) => {
            const checked = validateProject(source);
            if (project && checked.id === project.id) {
              applyProject(app, checked, project.id);
            } else {
              checked.id = defaultProject(checked.runtime).id;
              insertProject(app, checked);
            }
            setChosen(checked.id);
          }}
        />
      )}
    </div>
  );
};
const ProjectEditor = ({
  project,
  disabled,
  onSave,
}: {
  project: EngineeringProject;
  disabled: boolean;
  onSave: (project: EngineeringProject) => void;
}) => {
  const [name, setName] = useState(project.name);
  const [instructions, setInstructions] = useState(project.instructions);
  const [error, setError] = useState("");
  return (
    <form
      className="engineering-project-editor"
      onKeyDown={(event) => event.stopPropagation()}
      onSubmit={(event) => {
        event.preventDefault();
        try {
          onSave({ ...project, name, instructions });
          setError("");
        } catch (error) {
          setError((error as Error).message);
        }
      }}
    >
      <label className="engineering-field">
        <span>{t("engineering.name")}</span>
        <input
          disabled={disabled}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="engineering-field">
        <span>{t("engineering.instructions")}</span>
        <textarea
          disabled={disabled}
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
        />
      </label>
      <button type="submit" disabled={disabled}>
        {t("engineering.saveProject")}
      </button>
      {error && (
        <p role="alert" className="engineering-error">
          {error}
        </p>
      )}
    </form>
  );
};
