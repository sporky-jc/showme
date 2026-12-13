import { afterEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import reducers from "../reducers";
import { API } from "../api";
import { fakeNetwork } from "../test/testUtils";
import App from "./App";

// index.html shows a "Loading..." overlay (#app-loading) while the app's code
// downloads. The app takes it away once it has drawn its first screen.

describe("App", () => {
  afterEach(() => document.getElementById("app-loading")?.remove());

  it("removes the startup Loading... overlay once it has drawn its first screen", () => {
    const overlay = document.createElement("div");
    overlay.id = "app-loading";
    document.body.appendChild(overlay);

    API.defaults.adapter = fakeNetwork(() => 401);
    render(
      <Provider store={configureStore({ reducer: reducers })}>
        <App />
      </Provider>
    );

    expect(document.getElementById("app-loading")).toBeNull();
  });

  // The footer is drawn by the top bar (so it can be put out of reach while
  // logging out): there is still just one
  it("has one footer", () => {
    API.defaults.adapter = fakeNetwork(() => 401);
    render(
      <Provider store={configureStore({ reducer: reducers })}>
        <App />
      </Provider>
    );

    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
  });
});
