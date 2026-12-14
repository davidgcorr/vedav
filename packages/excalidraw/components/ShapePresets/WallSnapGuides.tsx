import { sceneCoordsToViewportCoords } from "@excalidraw/common";

import { useExcalidrawAppState } from "../App";

import type { WallSnapResult } from "./wallSnapping";
import type { WallPoint } from "./walls";

export const WallSnapGuides = ({ snap }: { snap: WallSnapResult | null }) => {
  const state = useExcalidrawAppState();
  if (!snap || (!snap.joint && !snap.guides.length)) {
    return null;
  }
  const viewport = (p: WallPoint) => {
    const v = sceneCoordsToViewportCoords(
      { sceneX: p[0], sceneY: p[1] },
      state,
    );
    return [v.x - state.offsetLeft, v.y - state.offsetTop];
  };
  const point = snap.joint && viewport(snap.joint);
  return (
    <g className="wall-snap-guides" data-testid="wall-snap-guides">
      {snap.guides.map(([a, b], index) => {
        const p = viewport(a);
        const q = viewport(b);
        return <line key={index} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} />;
      })}
      {point && (
        <circle
          data-testid="wall-snap-joint"
          cx={point[0]}
          cy={point[1]}
          r={5}
        />
      )}
    </g>
  );
};
