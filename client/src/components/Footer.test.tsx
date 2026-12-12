import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import Footer from "./Footer";
import { renderWithApp } from "../test/testUtils";

const renderFooter = (classCodes: boolean, user: object = {}) =>
  renderWithApp(<Footer />, { state: { user, features: { senseHighlights: false, senseCoach: false, classCodes } } });

describe("Footer", () => {
  it("keeps its copyright line", () => {
    renderFooter(false);
    expect(screen.getByText(/Copyright:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show ME" })).toBeInTheDocument();
  });

  it("links to the Privacy page while family sign-up is on", () => {
    renderFooter(true);
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  it("has no Privacy link for a signed-in kid, or while family sign-up is off", () => {
    renderFooter(true, { id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" });
    expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
    renderFooter(false);
    expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  });
});
