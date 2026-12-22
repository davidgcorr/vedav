import { useEffect, useId, useRef, useState } from "react";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import { t } from "../../i18n";
import { useLiveEditor } from "../../hooks/useLiveEditor";
import { useUIAppState } from "../../context/ui-appState";
import { useApp } from "../App";
import { DiagramOptionPicker } from "../DiagramOptionPicker";
import { DiagramHelp } from "../DiagramHelp";
import { FilledButton } from "../FilledButton";
import { copyIcon, ArrowIcon } from "../icons";

import {
  connectWorkflowNodes,
  edgeKinds,
  exportWorkflow,
  frameworkNames,
  frameworks,
  getEdgeData,
  getNodeData,
  resolvedNodeData,
  updateWorkflowEdge,
  updateWorkflowNode,
} from "./data";
import { edgeIcons, frameworkIcons, nodeIcons } from "./icons";

import "./AgentWorkflow.scss";

import type { AppClassProperties } from "../../types";

import type { EdgeKind, WorkflowEdgeData, WorkflowNodeData } from "./data";

const eventSuggestions = {
  generic: ["input", "before_tool", "after_tool", "completed"],
  langgraph: ["on_chain_start", "on_chain_end", "on_tool_start", "on_tool_end"],
  pi: [
    "before_agent_start",
    "tool_call",
    "tool_result",
    "turn_end",
    "agent_end",
    "session_start",
  ],
  opencode: [
    "tool.execute.before",
    "tool.execute.after",
    "session.idle",
    "session.error",
  ],
};

const NumberField = ({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) => {
  const [text, setText] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = inputRef.current;
    if (!input || input.ownerDocument.activeElement !== input) {
      setText(String(value));
    }
  }, [value]);
  return (
    <label className="agent-workflow-properties__field">
      {label}
      <input
        ref={inputRef}
        type="text"
        inputMode={step < 1 ? "decimal" : "numeric"}
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        value={text}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setText(next);
          if (/^\d+(?:\.\d+)?$/.test(next)) {
            const parsed = Number(next);
            if (
              parsed >= min &&
              parsed <= max &&
              (step < 1 || Number.isInteger(parsed))
            ) {
              onChange(parsed);
            }
          }
        }}
        onBlur={() => setText(String(value))}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const parsed = Number(text);
            const next = Math.min(
              max,
              Math.max(
                min,
                Number(
                  (
                    (Number.isFinite(parsed) ? parsed : value) +
                    (event.key === "ArrowUp" ? step : -step)
                  ).toFixed(8),
                ),
              ),
            );
            setText(String(next));
            onChange(next);
          }
        }}
      />
    </label>
  );
};

const CopyWorkflow = ({
  app,
  anchor,
  beforeCopy,
  revision,
}: {
  app: AppClassProperties;
  anchor: string;
  beforeCopy?: () => Promise<void>;
  revision: string;
}) => {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setCopied(false);
    setError("");
  }, [anchor, revision]);
  return (
    <>
      <FilledButton
        icon={copyIcon}
        color="muted"
        variant="outlined"
        fullWidth
        label={t(copied ? "agentWorkflow.copied" : "agentWorkflow.copy")}
        onClick={() => {
          void (async () => {
            try {
              await beforeCopy?.();
              const graph = exportWorkflow(
                app.scene.getNonDeletedElements(),
                anchor,
              );
              await app.ownerWindow.navigator.clipboard.writeText(
                JSON.stringify(graph, null, 2),
              );
              setCopied(true);
              setError("");
            } catch {
              setError(t("agentWorkflow.copyFailed"));
            }
          })();
        }}
      />
      {error && <p role="alert">{error}</p>}
    </>
  );
};

const NodeEditor = ({
  element,
  value,
}: {
  element: ExcalidrawElement;
  value: WorkflowNodeData;
}) => {
  const app = useApp();
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [target, setTarget] = useState("");
  const [kind, setKind] = useState<EdgeKind>(
    value.kind === "router"
      ? "conditional"
      : ["prompt", "skill", "state"].includes(value.kind)
      ? "context"
      : value.kind === "event"
      ? "event"
      : "next",
  );
  const [condition, setCondition] = useState("");
  const [connectError, setConnectError] = useState("");
  const { draft, setDraft, flush, error, pending } = useLiveEditor({
    value,
    keyOf: JSON.stringify,
    ownerWindow: app.ownerWindow,
    save: (data, isCurrent) => {
      if (isCurrent()) {
        updateWorkflowNode(app, element.id, data);
      }
    },
  });
  useEffect(() => {
    const commit = (event: PointerEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) {
        void flush();
      }
    };
    app.ownerDocument.addEventListener("pointerdown", commit, true);
    return () =>
      app.ownerDocument.removeEventListener("pointerdown", commit, true);
  }, [app, flush]);
  const field = (
    key: "name" | "model" | "instructions" | "event" | "condition" | "resource",
    label: string,
    multiline = false,
  ) => (
    <label className="agent-workflow-properties__field">
      {label}
      {multiline ? (
        <textarea
          rows={5}
          value={draft[key]}
          maxLength={key === "instructions" ? 6000 : 500}
          spellCheck={false}
          onChange={(event) =>
            setDraft({ ...draft, [key]: event.currentTarget.value })
          }
          onBlur={() => void flush()}
        />
      ) : (
        <input
          value={draft[key]}
          maxLength={key === "name" ? 80 : key === "resource" ? 240 : 160}
          list={key === "event" ? `${id}-events` : undefined}
          onChange={(event) =>
            setDraft({ ...draft, [key]: event.currentTarget.value })
          }
          onBlur={() => void flush()}
        />
      )}
    </label>
  );
  const targets = app.scene
    .getNonDeletedElements()
    .filter(
      (node) => node.id !== element.id && !node.locked && getNodeData(node),
    );
  const tuning = draft.kind === "agent" || draft.kind === "model";
  return (
    <div
      ref={panel}
      className="agent-workflow-properties"
      data-testid="agent-workflow-properties"
      aria-busy={pending}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h3 className="agent-workflow-properties__heading">
        {nodeIcons[draft.kind]}
        {t(`agentWorkflow.${draft.kind}`)}
        <DiagramHelp
          label={t("agentWorkflow.title")}
          text={t("agentWorkflow.help")}
        />
      </h3>
      {field("name", t("agentWorkflow.name"))}
      <DiagramOptionPicker
        label={t("agentWorkflow.framework")}
        name={`${id}-framework`}
        value={draft.framework}
        options={frameworks.map((framework) => ({
          value: framework,
          label: frameworkNames[framework],
          icon: frameworkIcons[framework],
        }))}
        onChange={(framework) => setDraft({ ...draft, framework })}
      />
      {tuning && (
        <>
          {field("model", t("agentWorkflow.modelName"))}
          <div className="agent-workflow-properties__row">
            <NumberField
              label={t("agentWorkflow.temperature")}
              value={draft.temperature}
              min={0}
              max={2}
              step={0.1}
              onChange={(temperature) => setDraft({ ...draft, temperature })}
            />
            <NumberField
              label={t(
                draft.kind === "model"
                  ? "agentWorkflow.maxTokens"
                  : "agentWorkflow.maxSteps",
              )}
              value={draft.kind === "model" ? draft.maxTokens : draft.maxSteps}
              min={1}
              max={draft.kind === "model" ? 1000000 : 1000}
              onChange={(value) =>
                setDraft(
                  draft.kind === "model"
                    ? { ...draft, maxTokens: value }
                    : { ...draft, maxSteps: value },
                )
              }
            />
          </div>
        </>
      )}
      {draft.kind === "event" && (
        <>
          {field("event", t("agentWorkflow.eventName"))}
          <datalist id={`${id}-events`}>
            {eventSuggestions[draft.framework].map((event) => (
              <option value={event} key={event} />
            ))}
          </datalist>
        </>
      )}
      {["skill", "tool"].includes(draft.kind) &&
        field("resource", t("agentWorkflow.resource"))}
      {draft.kind === "router" &&
        field("condition", t("agentWorkflow.condition"), true)}
      {!["start", "end", "router"].includes(draft.kind) &&
        field(
          "instructions",
          t(
            ["event", "state", "tool"].includes(draft.kind)
              ? "agentWorkflow.logic"
              : "agentWorkflow.instructions",
          ),
          true,
        )}
      <div className="agent-workflow-properties__connection">
        <label className="agent-workflow-properties__field">
          {t("agentWorkflow.connectTo")}
          <select
            value={target}
            onChange={(event) => setTarget(event.currentTarget.value)}
          >
            <option value="">{t("agentWorkflow.chooseNode")}</option>
            {targets.map((node) => (
              <option key={node.id} value={node.id}>
                {
                  resolvedNodeData(node, app.scene.getNonDeletedElements())!
                    .name
                }
              </option>
            ))}
          </select>
        </label>
        <DiagramOptionPicker
          label={t("agentWorkflow.edge")}
          name={`${id}-edge`}
          value={kind}
          options={edgeKinds.map((value) => ({
            value,
            label: t(`agentWorkflow.${value}`),
            icon: edgeIcons[value],
          }))}
          onChange={setKind}
        />
        <label className="agent-workflow-properties__field">
          {t("agentWorkflow.condition")}
          <input
            value={condition}
            maxLength={500}
            onChange={(event) => setCondition(event.currentTarget.value)}
          />
        </label>
        <FilledButton
          fullWidth
          variant="outlined"
          color="muted"
          icon={ArrowIcon}
          disabled={!target}
          label={t("agentWorkflow.connect")}
          onClick={() => {
            void (async () => {
              try {
                await flush();
                connectWorkflowNodes(app, element.id, target, {
                  version: 1,
                  role: "edge",
                  kind,
                  condition,
                });
                setConnectError("");
              } catch (error) {
                setConnectError((error as Error).message);
              }
            })();
          }}
        />
      </div>
      <CopyWorkflow
        app={app}
        anchor={element.id}
        beforeCopy={flush}
        revision={JSON.stringify(draft)}
      />
      {(error || connectError) && <p role="alert">{error || connectError}</p>}
    </div>
  );
};

const EdgeEditor = ({
  element,
  value,
}: {
  element: ExcalidrawElement;
  value: WorkflowEdgeData;
}) => {
  const app = useApp();
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const { draft, setDraft, flush, error } = useLiveEditor({
    value,
    keyOf: JSON.stringify,
    ownerWindow: app.ownerWindow,
    save: (data, isCurrent) => {
      if (isCurrent()) {
        updateWorkflowEdge(app, element.id, data);
      }
    },
  });
  useEffect(() => {
    const commit = (event: PointerEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) {
        void flush();
      }
    };
    app.ownerDocument.addEventListener("pointerdown", commit, true);
    return () =>
      app.ownerDocument.removeEventListener("pointerdown", commit, true);
  }, [app, flush]);
  return (
    <div
      ref={panel}
      className="agent-workflow-properties"
      data-testid="agent-workflow-properties"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <h3 className="agent-workflow-properties__heading">
        {ArrowIcon}
        {t("agentWorkflow.edge")}
      </h3>
      <DiagramOptionPicker
        label={t("agentWorkflow.edge")}
        name={`${id}-edge`}
        value={draft.kind}
        options={edgeKinds.map((value) => ({
          value,
          label: t(`agentWorkflow.${value}`),
          icon: edgeIcons[value],
        }))}
        onChange={(kind) => setDraft({ ...draft, kind })}
      />
      <label className="agent-workflow-properties__field">
        {t("agentWorkflow.condition")}
        <textarea
          rows={3}
          value={draft.condition}
          maxLength={500}
          onChange={(event) =>
            setDraft({ ...draft, condition: event.currentTarget.value })
          }
          onBlur={() => void flush()}
        />
      </label>
      <CopyWorkflow
        app={app}
        anchor={element.id}
        beforeCopy={flush}
        revision={JSON.stringify(draft)}
      />
      {error && <p role="alert">{error}</p>}
    </div>
  );
};

export const AgentWorkflowProperties = () => {
  const app = useApp();
  const state = useUIAppState();
  const elements = app.scene.getNonDeletedElements();
  const selected = app.scene.getSelectedElements(state);
  const targets = selected.map((element) =>
    element.type === "text" && element.containerId
      ? app.scene.getNonDeletedElement(element.containerId)
      : elements.find(
          (node) =>
            getNodeData(node) &&
            node.groupIds.some((group) => element.groupIds.includes(group)),
        ) ?? element,
  );
  if (
    !targets.length ||
    state.viewModeEnabled ||
    targets.some(
      (element) =>
        !element || (!getNodeData(element) && !getEdgeData(element, elements)),
    )
  ) {
    return null;
  }
  const unique = [
    ...new Map(targets.map((element) => [element!.id, element!])).values(),
  ];
  if (unique.length === 1) {
    const element = unique[0];
    if (element.locked) {
      return null;
    }
    const node = resolvedNodeData(element, elements);
    if (node) {
      return <NodeEditor key={element.id} element={element} value={node} />;
    }
    const edge = getEdgeData(element, elements);
    return edge ? (
      <EdgeEditor key={element.id} element={element} value={edge} />
    ) : null;
  }
  const anchor =
    unique.find((element) => getNodeData(element)) ??
    unique.find(
      (element) =>
        element.type === "arrow" &&
        getNodeData(
          elements.find((node) => node.id === element.startBinding?.elementId),
        ),
    );
  if (!anchor) {
    return null;
  }
  const graph = exportWorkflow(elements, anchor.id);
  return (
    <div
      className="agent-workflow-properties"
      data-testid="agent-workflow-summary"
    >
      <h3 className="agent-workflow-properties__heading">
        {t("agentWorkflow.workflow")}
      </h3>
      <p>
        {t("agentWorkflow.nodeCount", { count: graph.nodes.length })} ·{" "}
        {t("agentWorkflow.edgeCount", { count: graph.edges.length })}
      </p>
      <CopyWorkflow
        app={app}
        anchor={anchor.id}
        revision={JSON.stringify(graph)}
      />
    </div>
  );
};
