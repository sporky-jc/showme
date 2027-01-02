import { describe, expect, it } from "vitest";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getFeatures } from "../actions/features";
import Home from "./Home";
import { renderWithApp } from "../test/testUtils";

describe("Home page", () => {
  it("welcomes a visitor who isn't signed in", () => {
    renderWithApp(<Home />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Don't just tell it. Show it!");
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();
  });

  it("offers a visitor \"Let's write\" when the classCodes feature is on", () => {
    renderWithApp(<Home />, { state: { features: { senseHighlights: false, senseCoach: false, classCodes: true } } });

    expect(screen.getByRole("button", { name: "Let's write" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in with Google" })).not.toBeInTheDocument();
  });

  it("shows a signed-in student their Today page", async () => {
    renderWithApp(<Home />, {
      state: { user: { firstName: "Ada", isAdmin: false } },
      respond: (config) => (config.url === "/MyPage" || config.url === "/" ? { status: 200, data: [] } : 200),
    });

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Hi Ada!");
    expect(screen.queryByRole("button", { name: "Sign in with Google" })).not.toBeInTheDocument();
  });

  // A parent, when the features couldn't be asked or the answer is late:
  // never a student's page
  it("never shows a grown-up a student's page while the features aren't known", async () => {
    let ok = false;
    const { store } = renderWithApp(<Home />, {
      state: { user: { id: "g-1", role: "grownUp", isAdmin: false } },
      respond: (config) => (config.url === "/features" ? (ok ? { status: 200, data: { classCodes: true } } : "offline") : { status: 200, data: [] }),
    });
    expect(screen.getByText("Loading...")).toBeInTheDocument();

    await act(() => store.dispatch(getFeatures([])));
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load this page.");
    expect(screen.queryByText(/Start showing/)).not.toBeInTheDocument();

    ok = true;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /My kids/ })).toBeInTheDocument();
  });

  // In JSX, anything written after a tag is text on the page, so a stray
  // character there (like a ";" after the page) shows up for visitors
  it("has no stray text around the page", () => {
    const { container } = renderWithApp(<Home />);

    const page = container.querySelector(".contenthome");
    const strayText = [...(page?.childNodes ?? [])]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .filter((text) => text?.trim());
    expect(strayText).toEqual([]);
  });
});
