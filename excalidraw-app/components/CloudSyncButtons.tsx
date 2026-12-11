import { Button } from "@excalidraw/excalidraw/components/Button";
import { DiagramHelp } from "@excalidraw/excalidraw/components/DiagramHelp";
import { t } from "@excalidraw/excalidraw/i18n";

import type { CloudSyncController } from "./useCloudSync";

const driveIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M9 3h6l7 12-3 6H5l-3-6 7-12Zm0 0 10 18M15 3 5 21M2 15h20" />
  </svg>
);
const dropboxIcon = (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m7 3 5 3.5L7 10 2 6.5 7 3Zm10 0 5 3.5-5 3.5-5-3.5L17 3ZM7 10l5 3.5L7 17l-5-3.5L7 10Zm10 0 5 3.5-5 3.5-5-3.5 5-3.5ZM7 18l5 3 5-3" />
  </svg>
);
export const CloudSyncButtons = ({
  cloud,
  disabled,
}: {
  cloud: CloudSyncController;
  disabled: boolean;
}) => (
  <div
    className="drawing-storage__cloud"
    role="group"
    aria-label={t("cloud.title")}
  >
    <div className="drawing-storage__cloud-buttons">
      {(["google", "dropbox"] as const).map((provider) => {
        const status = cloud.statuses[provider];
        const name = provider === "google" ? "Google Drive" : "Dropbox";
        const busy =
          status.state === "connecting" || status.state === "syncing";
        const connected = cloud.isConnected(provider);
        const label = t(
          connected ? "cloud.syncProvider" : "cloud.connectProvider",
          { provider: name },
        );
        return (
          <div key={provider} className="drawing-storage__cloud-provider">
            <Button
              aria-label={label}
              title={`${label} · ${t(`cloud.${status.state}`)}`}
              disabled={disabled || busy}
              aria-busy={busy}
              onSelect={() => {
                void cloud.connect(provider);
              }}
            >
              {provider === "google" ? driveIcon : dropboxIcon}
              {name}
              <span
                className={`drawing-storage__cloud-dot drawing-storage__cloud-dot--${status.state}`}
                role="status"
                aria-label={t(`cloud.${status.state}`)}
              />
            </Button>
            {(connected || status.state === "reconnect") && (
              <button
                type="button"
                className="drawing-storage__cloud-disconnect"
                aria-label={t("cloud.disconnectProvider", { provider: name })}
                title={t("cloud.disconnectProvider", { provider: name })}
                onClick={() => cloud.disconnect(provider)}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      <DiagramHelp
        label={t("cloud.privacyHelp")}
        text={t("cloud.privacyExplanation")}
      />
    </div>
    {(["google", "dropbox"] as const).map((provider) => {
      const status = cloud.statuses[provider];
      return status.error ? (
        <p key={provider} role="alert" className="drawing-storage__error">
          {status.error}
        </p>
      ) : status.conflicts ? (
        <p
          key={provider}
          role="status"
          className="drawing-storage__cloud-notice"
        >
          {t("cloud.conflicts", { count: status.conflicts })}
        </p>
      ) : null;
    })}
  </div>
);
