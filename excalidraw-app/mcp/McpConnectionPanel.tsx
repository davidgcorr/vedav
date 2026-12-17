import { useState } from "react";
import { Button } from "@excalidraw/excalidraw/components/Button";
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
      <h2>{t("mcp.title")}</h2>
      <p>{t("mcp.scope")}</p>
      <a
        href={`${import.meta.env.BASE_URL}mcp.html`}
        target="_blank"
        rel="noreferrer"
      >
        {t("mcp.documentation")}
      </a>
      <div role="status">{t(`mcp.${connection.status}`)}</div>
      {connection.status === "disconnected" ? (
        <Button
          disabled={!connection.configured}
          onSelect={() => void connection.connect()}
        >
          {t("mcp.connect")}
        </Button>
      ) : (
        <Button onSelect={connection.disconnect}>{t("mcp.disconnect")}</Button>
      )}
      {!connection.configured && <p>{t("mcp.notConfigured")}</p>}
      {credentials && (
        <>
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
          <Button
            onSelect={() => {
              void connection.ownerWindow.navigator.clipboard
                .writeText(config)
                .then(() => setCopied(true));
            }}
          >
            {t(copied ? "mcp.copied" : "mcp.copyConfig")}
          </Button>
          <label>
            {t("mcp.configuration")}
            <textarea
              readOnly
              rows={9}
              value={config}
              onFocus={(event) => event.currentTarget.select()}
              spellCheck={false}
            />
          </label>
          <p>{t("mcp.instructions")}</p>
        </>
      )}
      {connection.error && <div role="alert">{connection.error}</div>}
    </section>
  );
};
