import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Privacy from "./Privacy";
import { renderWithApp } from "../test/testUtils";

const PARTS = [
  "What we keep about your kid",
  "What we keep about you",
  "What kids write",
  "Who can see what",
  "Computer helpers",
  "Other companies",
  "On your device",
  "Deleting",
  "Students who sign in with Google",
  "Changes",
];

const renderPrivacy = () => {
  const respond = vi.fn(() => 200 as const);
  const view = renderWithApp(<Privacy />, { state: { user: {} }, route: "/privacy", respond });
  return { respond, ...view };
};

describe("Privacy", () => {
  it("has one heading for the page and one for each part, each part shut", () => {
    renderPrivacy();
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "The short of it" })).toBeInTheDocument();
    for (const name of PARTS) {
      const heading = screen.getByRole("heading", { level: 2, name });
      const button = within(heading).getByRole("button", { name });
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(document.getElementById(button.getAttribute("aria-controls")!)).not.toBeVisible();
    }
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(PARTS.length + 1);
  });

  it("opens a part from its button, and shuts it again", async () => {
    const user = userEvent.setup();
    renderPrivacy();
    const button = screen.getByRole("button", { name: "Deleting" });
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Nothing changes for 7 days, and you can press "Keep"\. Then the kid/)).toBeVisible();
    // The other parts stay shut
    expect(screen.getByRole("button", { name: "Changes" })).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("is words only: no request, no picture, no script, no link out", () => {
    const { respond, container } = renderPrivacy();
    expect(respond).not.toHaveBeenCalled();
    expect(container.querySelectorAll("img, picture, video, iframe, script, a")).toHaveLength(0);
  });

  // The lines task 18 promised this page would say (tasks/family-sign-up-plan.md)
  it("says what removing and deleting do", () => {
    const { container } = renderPrivacy();
    const words = container.textContent!;
    expect(words).toContain("Nothing changes for 7 days");
    expect(words).toContain("a sentence held because it worried us");
    expect(words).toContain("with no name on it");
    expect(words).toContain("For 30 days after that we keep a scrambled copy of your Google account id");
    expect(words).toContain("The server's logs still hold account ids until they run out. No names and no words.");
    expect(words).toContain("a cookie that lets your kids tap their name");
  });

  it("says the hard things plainly", () => {
    const { container } = renderPrivacy();
    const words = container.textContent!;
    expect(words).toContain("Anyone can open the Gallery.");
    expect(words).toContain("It does not keep approved sentences out of the Gallery.");
    expect(words).toContain("We keep them readable");
    expect(words).toContain("No check catches everything.");
    expect(words).toContain("There is no button to delete one sentence.");
    for (const company of ["Google", "MongoDB Atlas", "Netlify", "Cloudflare", "Google Fonts", "GitHub"]) expect(words).toContain(company);
  });

  it("names its own tab, and gives the name back on leaving", () => {
    document.title = "Show ME";
    const { unmount } = renderPrivacy();
    expect(document.title).toBe("Privacy - Show ME");
    unmount();
    expect(document.title).toBe("Show ME");
  });
});
