import { describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { Route, Routes, useLocation } from "react-router";
import Footer from "./Footer";
import { renderWithApp } from "../test/testUtils";

const renderFooter = (classCodes: boolean, user: object = {}) =>
  renderWithApp(<Footer />, { state: { user, features: { senseHighlights: false, senseCoach: false, classCodes, secondLook: false } } });

describe("Footer", () => {
  it("keeps its copyright line", () => {
    renderFooter(false);
    expect(screen.getByText(/Copyright:/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show ME" })).toBeInTheDocument();
  });

  it("goes home with a real link, and adds no # to the address", () => {
    const Where = () => {
      const { pathname, hash } = useLocation();
      return <p data-testid="where">{pathname + hash}</p>;
    };
    renderWithApp(
      <Routes>
        <Route path="*" element={<><Where /><Footer /></>} />
      </Routes>,
      { route: "/about", state: { user: {}, features: { senseHighlights: false, senseCoach: false, classCodes: false, secondLook: false } } }
    );
    const link = screen.getByRole("link", { name: "Show ME" });
    // The href is the real guard: the old link's press also landed on "/"
    expect(link).toHaveAttribute("href", "/");
    fireEvent.click(link);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
  });

  // While someone logs out the footer is out of reach, like the page above it
  it("is out of reach only when told", () => {
    const { unmount } = renderWithApp(<Footer inert />);
    expect(screen.getByRole("contentinfo", { hidden: true })).toHaveAttribute("inert");
    unmount();
    renderFooter(false);
    expect(screen.getByRole("contentinfo")).not.toHaveAttribute("inert");
  });

  it.each([true, false])("links to the Privacy page (family sign-up on: %s)", (on) => {
    renderFooter(on);
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });

  it("links to the Terms page while signed out", () => {
    renderFooter(false);
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("keeps the Terms link for a signed-in kid", () => {
    renderFooter(true, { id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" });
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
  });

  it("has no Privacy link for a signed-in kid", () => {
    renderFooter(true, { id: "kid-1", firstName: "Brave Otter", isAdmin: false, role: "kid" });
    expect(screen.queryByRole("link", { name: "Privacy" })).not.toBeInTheDocument();
  });
});
