import { pointFrom } from "@excalidraw/math";

import type { ExcalidrawElementSkeleton } from "@excalidraw/element/transform";

type Point = readonly [number, number];
type Path = readonly Point[];
const box = (x: number, y: number, w: number, h: number): Path => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
const oval = (x: number, y: number, rx: number, ry: number): Path =>
  Array.from({ length: 33 }, (_, i) => {
    const angle = (i / 32) * Math.PI * 2;
    return [x + Math.cos(angle) * rx, y + Math.sin(angle) * ry];
  });

// One 24-unit symbol vocabulary for both library previews and native canvas lines.
export type BlockSymbolKind =
  | "server"
  | "database"
  | "storage"
  | "api"
  | "agent"
  | "model"
  | "prompt"
  | "skill"
  | "tool"
  | "event"
  | "router"
  | "state"
  | "start"
  | "end";
export const blockSymbols: Record<BlockSymbolKind, readonly Path[]> = {
  server: [
    box(3, 3, 18, 18),
    [
      [3, 9],
      [21, 9],
    ],
    [
      [3, 15],
      [21, 15],
    ],
    [
      [6, 6],
      [8, 6],
    ],
    [
      [6, 12],
      [8, 12],
    ],
    [
      [6, 18],
      [8, 18],
    ],
    [
      [16, 6],
      [18, 6],
    ],
    [
      [16, 12],
      [18, 12],
    ],
    [
      [16, 18],
      [18, 18],
    ],
  ],
  database: [
    oval(12, 5, 8, 3),
    [
      [4, 5],
      [4, 19],
    ],
    [
      [20, 5],
      [20, 19],
    ],
    ...[12, 19].map(
      (y): Path =>
        Array.from({ length: 17 }, (_, i) => {
          const angle = (i / 16) * Math.PI;
          return [12 + Math.cos(angle) * 8, y + Math.sin(angle) * 3];
        }),
    ),
  ],
  storage: [
    [
      [5, 3],
      [19, 3],
      [22, 16],
      [22, 21],
      [2, 21],
      [2, 16],
      [5, 3],
    ],
    [
      [2, 16],
      [22, 16],
    ],
    [
      [6, 18.5],
      [8, 18.5],
    ],
    oval(18, 18.5, 0.6, 0.6),
  ],
  api: [
    box(8, 3, 8, 18),
    [
      [2, 8],
      [11, 8],
      [9, 6],
    ],
    [
      [11, 8],
      [9, 10],
    ],
    [
      [22, 16],
      [13, 16],
      [15, 14],
    ],
    [
      [13, 16],
      [15, 18],
    ],
  ],
  agent: [
    box(4, 7, 16, 13),
    [
      [12, 3],
      [12, 7],
    ],
    oval(12, 2.5, 1, 1),
    oval(8, 12, 1, 1),
    oval(16, 12, 1, 1),
    [
      [8, 16],
      [16, 16],
    ],
    [
      [1, 11],
      [1, 16],
    ],
    [
      [23, 11],
      [23, 16],
    ],
  ],
  model: [
    box(6, 6, 12, 12),
    ...[9, 15].flatMap((n): Path[] => [
      [
        [n, 2],
        [n, 6],
      ],
      [
        [n, 18],
        [n, 22],
      ],
      [
        [2, n],
        [6, n],
      ],
      [
        [18, n],
        [22, n],
      ],
    ]),
  ],
  prompt: [
    [
      [3, 3],
      [21, 3],
      [21, 17],
      [9, 17],
      [3, 22],
      [3, 3],
    ],
    [
      [7, 8],
      [17, 8],
    ],
    [
      [7, 12],
      [14, 12],
    ],
  ],
  skill: [
    [
      [3, 7],
      [12, 2],
      [21, 7],
      [12, 12],
      [3, 7],
    ],
    [
      [3, 12],
      [12, 17],
      [21, 12],
    ],
    [
      [3, 17],
      [12, 22],
      [21, 17],
    ],
  ],
  tool: [
    [
      [14, 3],
      [10, 7],
      [11, 12],
      [2, 21],
      [5, 24],
      [14, 15],
      [19, 16],
      [23, 12],
      [23, 7],
      [18, 12],
      [14, 8],
      [19, 3],
      [14, 3],
    ],
  ],
  event: [
    [
      [13, 2],
      [4, 14],
      [11, 14],
      [10, 22],
      [20, 9],
      [13, 9],
      [13, 2],
    ],
  ],
  router: [
    [
      [2, 12],
      [10, 12],
      [17, 5],
      [22, 5],
    ],
    [
      [10, 12],
      [17, 19],
      [22, 19],
    ],
    [
      [19, 2],
      [22, 5],
      [19, 8],
    ],
    [
      [19, 16],
      [22, 19],
      [19, 22],
    ],
  ],
  state: [
    box(3, 3, 18, 18),
    [
      [3, 9],
      [21, 9],
    ],
    [
      [9, 9],
      [9, 21],
    ],
    [
      [3, 15],
      [21, 15],
    ],
  ],
  start: [
    oval(12, 12, 10, 10),
    [
      [10, 7],
      [17, 12],
      [10, 17],
      [10, 7],
    ],
  ],
  end: [oval(12, 12, 10, 10), box(8, 8, 8, 8)],
};

export const BlockSymbol = ({ kind }: { kind: BlockSymbolKind }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {blockSymbols[kind].map((path, index) => (
      <polyline
        key={index}
        points={path.map((point) => point.join(",")).join(" ")}
      />
    ))}
  </svg>
);

export const symbolSkeletons = (
  kind: BlockSymbolKind,
  x: number,
  y: number,
  size: number,
  groupId: string,
  color: string,
): ExcalidrawElementSkeleton[] =>
  blockSymbols[kind].map((path) => {
    const [firstX, firstY] = path[0];
    const scale = size / 24;
    return {
      type: "line",
      x: x + firstX * scale,
      y: y + firstY * scale,
      width:
        (Math.max(...path.map(([px]) => px)) -
          Math.min(...path.map(([px]) => px))) *
        scale,
      height:
        (Math.max(...path.map(([, py]) => py)) -
          Math.min(...path.map(([, py]) => py))) *
        scale,
      points: path.map(([px, py]) =>
        pointFrom((px - firstX) * scale, (py - firstY) * scale),
      ),
      strokeColor: color,
      strokeWidth: 1.5,
      backgroundColor: "transparent",
      roughness: 0,
      groupIds: [groupId],
    };
  });
