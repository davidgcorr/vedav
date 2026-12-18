import { Excalidraw } from "../index";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "../tests/test-utils";

import { useApp } from "./App";
import { Toolbar } from "./Toolbar";

const OverflowToolbar = () => {
  const app = useApp();
  return (
    <div data-testid="overflow-toolbar">
      <Toolbar
        app={app}
        appState={app.state}
        setAppState={app.setAppState}
        UIOptions={app.props.UIOptions}
        onPenModeToggle={app.togglePenMode}
        onLockToggle={() => {}}
        heading={null}
        overflowTools
      />
    </div>
  );
};

it("keeps relocated tools available and selectable through the overflow menu", async () => {
  await render(
    <Excalidraw>
      <OverflowToolbar />
    </Excalidraw>,
  );
  const toolbar = screen.getByTestId("overflow-toolbar");
  const trigger = toolbar.querySelector<HTMLButtonElement>(
    ".App-toolbar__extra-tools-trigger",
  )!;
  fireEvent.click(trigger);
  for (const type of [
    "hand",
    "triangle",
    "sculpt",
    "stickynote",
    "eraser",
    "data-table",
  ]) {
    expect(within(toolbar).getByTestId(`overflow-${type}`)).toBeVisible();
  }
  fireEvent.click(within(toolbar).getByTestId("overflow-triangle"));
  await waitFor(() => expect(window.h.state.activeTool.type).toBe("triangle"));
  fireEvent.click(trigger);
  fireEvent.click(within(toolbar).getByTestId("overflow-data-table"));
  await waitFor(() =>
    expect(
      window.h.elements.some((element) => element.customData?.dataTable),
    ).toBe(true),
  );
});
