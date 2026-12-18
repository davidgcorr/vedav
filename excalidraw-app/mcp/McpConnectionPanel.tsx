import { useEffect, useState } from "react";
import { FilledButton } from "@excalidraw/excalidraw/components/FilledButton";
import {
  AIIcon,
  LinkIcon,
  copyIcon,
  tablerCheckIcon,
  ExternalLinkIcon,
} from "@excalidraw/excalidraw/components/icons";
import { t } from "@excalidraw/excalidraw/i18n";

import "./McpConnectionPanel.scss";

import type { McpConnectionController } from "./useMcpConnection";

export const McpConnectionPanel = ({
  connection,
}: {
  connection: McpConnectionController;
}) => {
  const [copied, setCopied] = useState(false);
  const credentials = connection.credentials;
  useEffect(() => setCopied(false), [credentials]);
  const config = credentials
    ? JSON.stringify(
        {
          mcpServers: {
            vedav: {
              url: credentials.url,
              headers: { Authorization: `Bearer ${credentials.token}` },
            },
          },
        },
        null,
        2,
      )
    : "";
  return (
    <section className="mcp-connection" aria-label={t("mcp.title")}>
      <header className="mcp-connection__header">
        <span className="mcp-connection__identity" aria-hidden="true">
          {AIIcon}
        </span>
        <h2>{t("mcp.title")}</h2>
      </header>
      <p>{t("mcp.scope")}</p>
      <div className="mcp-connection__session">
        <div
          className={`mcp-connection__status mcp-connection__status--${connection.status}`}
          role="status"
        >
          <span aria-hidden="true" />
          {t(`mcp.${connection.status}`)}
        </div>
        {connection.status === "disconnected" ? (
          <FilledButton
            fullWidth
            icon={LinkIcon}
            label={t("mcp.connect")}
            disabled={!connection.configured}
            onClick={() => void connection.connect()}
          />
        ) : (
          <FilledButton
            fullWidth
            color="muted"
            variant="outlined"
            label={t("mcp.disconnect")}
            onClick={connection.disconnect}
          />
        )}
      </div>
      {!connection.configured && <p>{t("mcp.notConfigured")}</p>}
      {credentials && (
        <div className="mcp-connection__credentials">
          <label>
            {t("mcp.endpoint")}
            <input readOnly value={credentials.url} />
          </label>
          <label>
            {t("mcp.token")}
            <input
              readOnly
              type="password"
              value={credentials.token}
              autoComplete="off"
            />
          </label>
          <FilledButton
            fullWidth
            variant="outlined"
            color="muted"
            icon={copied ? tablerCheckIcon : copyIcon}
            label={t(copied ? "mcp.copied" : "mcp.copyConfig")}
            onClick={() => {
              void connection.ownerWindow.navigator.clipboard
                .writeText(config)
                .then(() => setCopied(true));
            }}
          />
          <label>
            {t("mcp.configuration")}
            <textarea
              readOnly
              rows={8}
              value={config}
              onFocus={(event) => event.currentTarget.select()}
              spellCheck={false}
            />
          </label>
        </div>
      )}
      <footer className="mcp-connection__footer">
        <details>
          <summary>{t("mcp.howItWorks")}</summary>
          <p>{t("mcp.instructions")}</p>
        </details>
        <a
          href={`${import.meta.env.BASE_URL}mcp.html`}
          target="_blank"
          rel="noreferrer"
        >
          {t("mcp.documentation")}
          <span aria-hidden="true">{ExternalLinkIcon}</span>
        </a>
      </footer>
      {connection.error && <div role="alert">{connection.error}</div>}
    </section>
  );
};
