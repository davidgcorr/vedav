import { t } from "../../i18n";
import { ArrowIcon } from "../icons";

import { frameworkIcons, nodeIcons } from "./icons";
import {
  frameworkNames,
  insertWorkflowNode,
  insertWorkflowTemplate,
  nodeKinds,
} from "./data";

import "./AgentWorkflow.scss";

import type { AppClassProperties } from "../../types";

export const AgentWorkflowPicker = ({
  app,
  onInsert,
}: {
  app: AppClassProperties;
  onInsert: () => void;
}) => {
  const insert = (run: () => void) => {
    try {
      if (
        app.state.viewModeEnabled ||
        !app.isInteractionEnabled() ||
        app.props.activeTool != null
      ) {
        throw new Error(t("agentWorkflow.readOnly"));
      }
      run();
      onInsert();
    } catch (error) {
      app.setAppState({ errorMessage: (error as Error).message });
    }
  };
  return (
    <section
      className="agent-workflow-picker"
      aria-label={t("agentWorkflow.blocks")}
    >
      <div className="agent-workflow-picker__templates">
        {(["langgraph", "pi", "opencode"] as const).map((framework) => (
          <button
            key={framework}
            type="button"
            title={t("agentWorkflow.template", {
              framework: frameworkNames[framework],
            })}
            aria-label={t("agentWorkflow.template", {
              framework: frameworkNames[framework],
            })}
            onClick={() =>
              insert(() => {
                insertWorkflowTemplate(app, framework);
              })
            }
          >
            {frameworkIcons[framework]}
            <span>{frameworkNames[framework]}</span>
          </button>
        ))}
      </div>
      <div className="agent-workflow-picker__nodes">
        {nodeKinds.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-label={t(`agentWorkflow.${kind}`)}
            onClick={() =>
              insert(() => {
                insertWorkflowNode(app, kind);
              })
            }
          >
            {nodeIcons[kind]}
            <span>{t(`agentWorkflow.${kind}`)}</span>
          </button>
        ))}
        <button
          type="button"
          aria-label={t("agentWorkflow.edge")}
          onClick={() =>
            insert(() => {
              app.setActiveTool({ type: "arrow" });
              app.setAppState({ selectedElementIds: {}, selectedGroupIds: {} });
            })
          }
        >
          {ArrowIcon}
          <span>{t("agentWorkflow.edge")}</span>
        </button>
      </div>
    </section>
  );
};
