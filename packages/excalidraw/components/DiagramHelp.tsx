import { HelpIconThin } from "./icons";
import { Tooltip, showTooltip, hideTooltip } from "./Tooltip";

export const DiagramHelp = ({
  label,
  text,
}: {
  label: string;
  text: string;
}) => (
  <Tooltip className="diagram-help" label={text} long>
    <button
      type="button"
      aria-label={label}
      onFocus={(event) =>
        showTooltip(event.currentTarget, text, { long: true })
      }
      onBlur={hideTooltip}
      onClick={(event) =>
        showTooltip(event.currentTarget, text, { long: true })
      }
    >
      {HelpIconThin}
    </button>
  </Tooltip>
);
