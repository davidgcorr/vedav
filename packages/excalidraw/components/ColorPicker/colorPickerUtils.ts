import {
  isTransparent,
  MAX_CUSTOM_COLORS_USED_IN_CANVAS,
} from "@excalidraw/common";

import type { ExcalidrawElement } from "@excalidraw/element/types";

import type { ColorPickerColor, ColorPaletteCustom } from "@excalidraw/common";

import { atom } from "../../editor-jotai";

export const getColorNameAndShadeFromColor = ({
  palette,
  color,
}: {
  palette: ColorPaletteCustom;
  color: string | null;
}): {
  colorName: ColorPickerColor;
  shade: number | null;
} | null => {
  if (!color) {
    return null;
  }
  for (const [colorName, colorVal] of Object.entries(palette)) {
    if (Array.isArray(colorVal)) {
      const shade = colorVal.indexOf(color);
      if (shade > -1) {
        return { colorName: colorName as ColorPickerColor, shade };
      }
    } else if (colorVal === color) {
      return { colorName: colorName as ColorPickerColor, shade: null };
    }
  }
  return null;
};

export const colorPickerHotkeyBindings = [
  ["q", "w", "e", "r", "t"],
  ["a", "s", "d", "f", "g"],
  ["z", "x", "c", "v", "b"],
].flat();

export const isCustomColor = ({
  color,
  palette,
}: {
  color: string;
  palette: ColorPaletteCustom;
}) => {
  const paletteValues = Object.values(palette).flat();
  return !paletteValues.includes(color);
};

export const getMostUsedCustomColors = (
  elements: readonly ExcalidrawElement[],
  type: Exclude<ColorPickerType, "canvasBackground">,
  palette: ColorPaletteCustom,
) => {
  const getColor = (element: ExcalidrawElement) =>
    type === "noteOutline"
      ? element.type === "stickynote" && element.outlineColor
      : type === "latexColor"
      ? element.customData?.latex?.color
      : type === "matrixColor"
      ? element.customData?.matrix?.color
      : type === "arrayColor"
      ? (element.customData?.arrayCell || element.type === "text") &&
        element.strokeColor
      : type === "matrixBackground"
      ? element.customData?.matrix?.backgroundColor
      : type === "arrayBackground"
      ? element.customData?.arrayCell?.cellStyle?.backgroundColor ??
        element.backgroundColor
      : type === "mindMapColor"
      ? element.customData?.mindMap?.color
      : type === "shapeAnimationColor"
      ? (element.type === "rectangle" ||
          element.type === "ellipse" ||
          element.type === "diamond") &&
        element.shapeAnimation?.color
      : type === "animationColor"
      ? (element.type === "arrow" ||
          element.type === "line" ||
          element.type === "freedraw" ||
          element.type === "rectangle" ||
          element.type === "diamond" ||
          element.type === "ellipse") &&
        element.animation?.color
      : type === "elementBackground"
      ? element.backgroundColor
      : element.strokeColor;

  const colors = elements
    .filter((element) => !element.isDeleted)
    .map(getColor)
    .filter(
      (color): color is string =>
        typeof color === "string" &&
        !!color &&
        !isTransparent(color) &&
        isCustomColor({ color, palette }),
    );

  const colorCountMap = new Map<string, number>();
  colors.forEach((color) => {
    colorCountMap.set(color, (colorCountMap.get(color) ?? 0) + 1);
  });

  return [...colorCountMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map((c) => c[0])
    .slice(0, MAX_CUSTOM_COLORS_USED_IN_CANVAS);
};

export type ActiveColorPickerSectionAtomType =
  | "custom"
  | "baseColors"
  | "shades"
  | "hex"
  | null;
export const activeColorPickerSectionAtom =
  atom<ActiveColorPickerSectionAtomType>(null);

export type ColorPickerType =
  | "canvasBackground"
  | "elementBackground"
  | "elementStroke"
  | "noteOutline"
  | "animationColor"
  | "shapeAnimationColor"
  | "latexColor"
  | "mindMapColor"
  | "measurementColor"
  | "matrixColor"
  | "matrixBackground"
  | "arrayColor"
  | "arrayBackground";

export const isStrokeColorPicker = (type: ColorPickerType) =>
  ![
    "canvasBackground",
    "elementBackground",
    "matrixBackground",
    "arrayBackground",
  ].includes(type);
