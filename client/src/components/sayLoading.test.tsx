import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import PageLoading from "./PageLoading";
import { CoversProvider, useCoversCount } from "./sayLoading";

// A stand-in for the top bar: its status line says "Loading" while any
// cover is up
const Bar = ({ children }: { children: ReactNode }) => {
  const [covers, change] = useCoversCount();
  return (
    <CoversProvider value={change}>
      <p role="status">{covers > 0 ? "Loading" : ""}</p>
      {children}
    </CoversProvider>
  );
};

const TwoCovers = ({ a, b }: { a: boolean; b: boolean }) => (
  <>
    {a && <PageLoading />}
    {b && <PageLoading />}
  </>
);

describe("useSayLoading", () => {
  it("says Loading while a page's cover is up, and nothing once it goes", () => {
    const { rerender } = render(
      <Bar>
        <PageLoading />
      </Bar>
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^Loading$/);

    rerender(<Bar>{null}</Bar>);
    expect(screen.getByRole("status")).toHaveTextContent(/^$/);
  });

  it("stays Loading until both of two covers are gone", () => {
    const { rerender } = render(
      <Bar>
        <TwoCovers a b />
      </Bar>
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^Loading$/);

    rerender(
      <Bar>
        <TwoCovers a={false} b />
      </Bar>
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^Loading$/);

    rerender(
      <Bar>
        <TwoCovers a={false} b={false} />
      </Bar>
    );
    expect(screen.getByRole("status")).toHaveTextContent(/^$/);
  });

  it("hides the cover's own box from screen readers, so Loading is heard once", () => {
    render(
      <Bar>
        <PageLoading />
      </Bar>
    );
    expect(screen.getByText("Loading...").closest("._loading_overlay_overlay")).toHaveAttribute("aria-hidden", "true");
    // The words are still there for anyone who sees them, and for tests
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });
});
