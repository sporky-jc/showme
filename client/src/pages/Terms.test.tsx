import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import Terms from "./Terms";
import { CONTACT_EMAIL } from "../contact";
import { renderWithApp } from "../test/testUtils";

const renderTerms = (user: object = {}) => {
  const respond = vi.fn(() => 200 as const);
  return { respond, ...renderWithApp(<Terms />, { state: { user }, route: "/terms", respond }) };
};

describe("Terms", () => {
  it("starts on its name, with a heading for students, then grown-ups, then each part", () => {
    renderTerms();
    expect(screen.getByRole("heading", { level: 1, name: "Terms" })).toHaveFocus();
    expect(screen.getAllByRole("heading").map((heading) => `${heading.tagName} ${heading.textContent}`)).toEqual([
      "H1 Terms",
      "H2 For students",
      "H2 For grown-ups",
      "H3 Who can use Show ME",
      "H3 What students write",
      "H3 What we may do",
      "H3 What we can't promise",
      "H3 Changes",
    ]);
  });

  it("hides nothing: no part to open", () => {
    renderTerms();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/Nobody watches Show ME all day\. If a kid is in danger, call your local emergency number\./)).toBeVisible();
    expect(screen.getByText("If you are under 13, ask a parent or teacher before you sign in.")).toBeVisible();
  });

  // True with family sign-up on or off. A page can't stand in for a yes
  it("says what the app doesn't check, and doesn't say that signing in is a grown-up's yes", () => {
    const { container } = renderTerms();
    expect(container).toHaveTextContent("Show ME doesn't check a student's age. We can't be sure that a grown-up said yes, or that it was the student's parent. Making sure is up to you.");
    expect(container).not.toHaveTextContent(/you agree|by signing in|by using/i);
  });

  it("asks the server for nothing, and links to the address and the Privacy page", () => {
    const { respond } = renderTerms();
    expect(respond).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([`mailto:${CONTACT_EMAIL}`, "/privacy"]);
  });

  it("has the rules for a kid signed in with a badge, but no link to the Privacy page", () => {
    renderTerms({ id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" });
    expect(screen.getByRole("heading", { level: 2, name: "For students" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  });
});
