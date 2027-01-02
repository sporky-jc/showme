import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router";
import About from "./About";
import { OpenLoginContext } from "../components/loginPopup";
import { renderWithApp } from "../test/testUtils";
import type { UserState } from "../reducers/user";

// "Join Us!" on the About page: a signed-in student goes to their page; a
// visitor who isn't signed in gets the sign-in pop-up (signing in then opens
// their page), instead of an empty page.

// Shows the current address
const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

// Draw the About page for `user` ({} = not signed in), with a pretend
// "open the sign-in pop-up" that records each call
const renderAbout = (user: UserState, senseCoach = false, classCodes = false) => {
  const openLogin = vi.fn();
  renderWithApp(
    <OpenLoginContext.Provider value={openLogin}>
      <About />
      <Where />
    </OpenLoginContext.Provider>,
    {
      state: { user, features: { senseHighlights: false, senseCoach, classCodes, secondLook: false } },
      route: "/about",
    }
  );
  return openLogin;
};

describe("About", () => {
  it("Join Us! opens the sign-in pop-up for a visitor who isn't signed in", async () => {
    const openLogin = renderAbout({});

    await userEvent.click(screen.getByRole("link", { name: "Join Us!" }));

    expect(openLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/about$/);
  });

  it("Join Us! takes a signed-in student to their sentences", async () => {
    const openLogin = renderAbout({ id: "g-ada", firstName: "Ada", lastName: "Lovelace" });

    await userEvent.click(screen.getByRole("link", { name: "Join Us!" }));

    expect(screen.getByTestId("where")).toHaveTextContent(/^\/MySentences$/);
    expect(openLogin).not.toHaveBeenCalled();
  });

  it("Start writing at the bottom does what Join Us! does", async () => {
    const openLogin = renderAbout({});

    await userEvent.click(screen.getByRole("link", { name: "Start writing" }));

    expect(openLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/about$/);
  });

  it("shows how it works and who checks the sentences", () => {
    renderAbout({});

    expect(screen.getByRole("heading", { level: 1, name: "Write sentences that paint pictures." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How it works" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Get your next Tell",
      "Show it your way",
      "Join the gallery",
    ]);
    expect(screen.getByRole("heading", { name: "Scribbles reads every one." })).toBeInTheDocument();
    // Promises only that Scribbles reads, never who Scribbles is
    // (tasks/claude-privacy-scribbles-plan.md)
    expect(screen.queryByText(/Show ME teacher|A person reads|A person always decides/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the gallery" })).toHaveAttribute("href", "/Gallery");
  });

  it("doesn't promise sense tips where the senseCoach feature is off", () => {
    renderAbout({});

    expect(screen.queryByRole("list", { name: "The five senses" })).not.toBeInTheDocument();
    expect(screen.queryByText(/tip for every sense/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tap a sense/)).not.toBeInTheDocument();
    expect(screen.getByText("This is how it works!")).toBeInTheDocument();
  });

  it("tells about sense tips where the senseCoach feature is on", () => {
    renderAbout({}, true);

    expect(screen.getByRole("list", { name: "The five senses" })).toBeInTheDocument();
    expect(screen.getByText(/Scribbles has a tip for every sense/)).toBeInTheDocument();
    // His first line is the same either way: this page has no sense buttons to tap
    expect(screen.queryByText(/Tap a sense/)).not.toBeInTheDocument();
    expect(screen.getByText("This is how it works!")).toBeInTheDocument();
  });

  it("lets anyone press Scribbles for a tip: only the tip is said, politely", () => {
    renderAbout({});
    const scribbles = screen.getByRole("button", { name: "Scribbles the pencil" });
    expect(scribbles).toHaveAccessibleDescription("Press him for a tip.");
    const tip = document.querySelector(".paper-about__scribbles .paper-bubble__tip")!;
    expect(tip).toHaveAttribute("aria-live", "polite");
    expect(tip).toBeEmptyDOMElement();
    // His first line isn't in the live region
    expect(screen.getByText("This is how it works!")).not.toHaveAttribute("aria-live");

    fireEvent.click(scribbles);
    expect(tip).toHaveTextContent("A Tell says it. A Show helps you see it.");
    fireEvent.click(scribbles);
    expect(tip).toHaveTextContent("Tiny details make big pictures.");
    fireEvent.click(scribbles);
    expect(tip).toHaveTextContent("Name one thing you can see or hear.");
    fireEvent.click(scribbles);
    expect(tip).toHaveTextContent("A Tell says it. A Show helps you see it.");
    expect(screen.getByText("This is how it works!")).toBeInTheDocument();
  });

  it("has no pretend review desk", () => {
    renderAbout({});

    expect(screen.queryByText("Approve")).not.toBeInTheDocument();
  });

  // The Privacy page is for grown-ups
  it("links to the Privacy page while family sign-up is on, but not for a signed-in kid", () => {
    renderAbout({}, false, true);
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  it("keeps the Terms link for a signed-in kid", () => {
    renderAbout({ id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" } as UserState, false, true);
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("has no Privacy link for a signed-in kid", () => {
    renderAbout({ id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" } as UserState, false, true);
    expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  });

  it("links to the Privacy page while family sign-up is off too", () => {
    renderAbout({});
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });
});
