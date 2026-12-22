import { AIIcon, ArrowIcon, codeIcon, loopIcon } from "../icons";

import { BlockSymbol } from "../LibraryBlocks/symbols";

import { nodeKinds } from "./data";

import type { EdgeKind, Framework, NodeKind } from "./data";

const icon = (path: React.ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);
export const nodeIcons = Object.fromEntries(
  nodeKinds.map((kind) => [kind, <BlockSymbol key={kind} kind={kind} />]),
) as Record<NodeKind, React.ReactNode>;
export const frameworkIcons: Record<Framework, React.ReactNode> = {
  generic: AIIcon,
  langgraph: icon(
    <>
      <rect x="2" y="3" width="6" height="6" rx="1" />
      <rect x="16" y="15" width="6" height="6" rx="1" />
      <path d="M5 9v9h11m3-3V6H8" />
    </>,
  ),
  pi: icon(<path d="M4 6h16M8 6l-2 14M16 6v11q0 4 4 2" />),
  opencode: codeIcon,
};
export const edgeIcons: Record<EdgeKind, React.ReactNode> = {
  next: ArrowIcon,
  conditional: nodeIcons.router,
  event: nodeIcons.event,
  retry: loopIcon,
  context: nodeIcons.prompt,
};
