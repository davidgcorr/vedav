import type { ExcalidrawElement, ExcalidrawLineElement } from "./types";

export const isWallElement = (
  element: ExcalidrawElement,
): element is ExcalidrawLineElement => {
  const data = element.customData?.vedavPreset;
  return (
    element.type === "line" &&
    "polygon" in element &&
    element.polygon === true &&
    element.points.length === 5 &&
    data?.version === 1 &&
    data.kind === "wall" &&
    Array.isArray(data.wallPoints) &&
    data.wallPoints.length >= 2 &&
    data.wallPoints.length <= 300 &&
    data.wallPoints.every(
      (p: unknown) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n: unknown) => typeof n === "number" && Number.isFinite(n)),
    )
  );
};

/** Local centreline endpoints and perpendicular thickness, independent of mitred caps. */
export const getWallGeometry = (element: ExcalidrawElement) => {
  if (!isWallElement(element)) {
    return null;
  }
  const [a, b, c, d] = element.points;
  const start = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2] as const;
  const end = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2] as const;
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const normal = length
    ? ([-(end[1] - start[1]) / length, (end[0] - start[0]) / length] as const)
    : ([0, 1] as const);
  const thickness = Math.abs(
    ((a[0] + b[0] - c[0] - d[0]) / 2) * normal[0] +
      ((a[1] + b[1] - c[1] - d[1]) / 2) * normal[1],
  );
  const midpoint = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2] as const;
  const data = element.customData!.vedavPreset;
  const area = (points: readonly (readonly number[])[]) =>
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length];
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0);
  const reverse =
    data.closed && area(data.wallPoints) * -Math.sign(area(element.points)) < 0;
  const outward = reverse ? normal : ([-normal[0], -normal[1]] as const);
  return { start, end, normal, outward, midpoint, length, thickness };
};

export const getWallSegmentIndex = (
  element: ExcalidrawElement,
): number | null => {
  if (!isWallElement(element)) {
    return null;
  }
  const data = element.customData!.vedavPreset;
  if (
    Number.isInteger(data.segmentIndex) &&
    data.segmentIndex >= 0 &&
    data.segmentIndex < data.wallPoints.length
  ) {
    return data.segmentIndex;
  }
  const reference = data.reference;
  if (
    !Array.isArray(reference) ||
    !Array.isArray(reference[1]) ||
    !Array.isArray(reference[2])
  ) {
    return null;
  }
  const x = (reference[1][0] + reference[2][0]) / 2;
  const y = (reference[1][1] + reference[2][1]) / 2;
  const end = data.wallPoints.findIndex(
    (point: readonly number[]) =>
      Array.isArray(point) && Math.hypot(point[0] - x, point[1] - y) < 1e-5,
  );
  return end < 0
    ? null
    : (end + data.wallPoints.length - 1) % data.wallPoints.length;
};
