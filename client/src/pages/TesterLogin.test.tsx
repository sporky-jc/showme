import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import { Route, Routes } from "react-router";
import TesterLogin from "./TesterLogin";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// The tester sign-in (tasks/tester-login-plan.md): a person testing by hand
// on staging or a preview types the pass from QA Wolf and picks a tester

const PASS = "v1.1900000000.abc";

const TESTER: Outcome = { status: 200, data: { id: "test-tester-parent", firstName: "Tester" } };
const renderTester = (
  answer: (config: InternalAxiosRequestConfig) => Outcome | Promise<Outcome> = () => 200,
  who: () => Outcome = () => TESTER
) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="/tester" element={<TesterLogin />} />
      <Route path="/MyKids" element={<p>The My kids page</p>} />
      <Route path="/" element={<p>The home page</p>} />
    </Routes>,
    {
      route: "/tester",
      respond: (config) => {
        requests.push(config);
        if (config.url === "/auth/test") return answer(config);
        if (config.url === "/Login") return who();
        return 404;
      },
    }
  );
  const logins = () => requests.filter((r) => r.url === "/auth/test");
  return { ...view, logins };
};
const typePass = (pass = PASS) => fireEvent.change(screen.getByLabelText("Tester pass"), { target: { value: pass } });
const parentButton = () => screen.getByRole("button", { name: "Sign in as tester parent" });
const studentButton = () => screen.getByRole("button", { name: "Sign in as tester student" });

afterEach(() => vi.restoreAllMocks());

describe("Tester sign-in", () => {
  it("has a heading, the page title, the warning, a pass box and one button per tester", () => {
    renderTester();
    expect(screen.getByRole("heading", { level: 1, name: "Tester sign-in" })).toBeInTheDocument();
    expect(document.title).toBe("Tester sign-in");
    expect(screen.getByText("Only type the pass on the staging site, or on a preview of a change you made yourself.")).toBeInTheDocument();
    const box = screen.getByLabelText("Tester pass");
    expect(box).toHaveAttribute("type", "password");
    expect(box).toHaveAttribute("autocomplete", "one-time-code");
    expect(parentButton()).toBeInTheDocument();
    expect(studentButton()).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each<Outcome>(["offline", 401])("signed in, but the page can't tell (%s): says so, keeps the pass, and can try again", async (first) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let asked = 0;
    renderTester(undefined, () => (++asked === 1 ? first : TESTER));
    typePass();
    fireEvent.click(parentButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work. Try again.");
    expect(screen.getByLabelText("Tester pass")).toHaveValue(PASS);
    expect(screen.getByLabelText("Tester pass")).not.toBeInvalid();
    fireEvent.click(parentButton());
    expect(await screen.findByText("The My kids page")).toBeInTheDocument();
  });

  it("Start clean is off at first, and its help line is read with it", () => {
    renderTester();
    const clean = screen.getByRole("checkbox", { name: "Start clean" });
    expect(clean).not.toBeChecked();
    expect(clean).toHaveAccessibleDescription("Removes this tester's own sentences and kids first.");
  });

  it("the parent button sends the pass once, as JSON, and lands on My kids", async () => {
    const { logins } = renderTester();
    typePass();
    fireEvent.click(parentButton());
    expect(await screen.findByText("The My kids page")).toBeInTheDocument();
    expect(logins()).toHaveLength(1);
    expect(logins()[0].method).toBe("post");
    expect(JSON.parse(logins()[0].data as string)).toEqual({ secret: PASS, role: "tester-parent" });
  });

  it("the student button signs in the tester student, fresh with Start clean, and lands at home", async () => {
    const { logins } = renderTester();
    typePass();
    fireEvent.click(screen.getByRole("checkbox", { name: "Start clean" }));
    fireEvent.click(studentButton());
    expect(await screen.findByText("The home page")).toBeInTheDocument();
    expect(JSON.parse(logins()[0].data as string)).toEqual({ secret: PASS, role: "tester-student", fresh: true });
  });

  it("never keeps the pass: not in storage, not in the address", async () => {
    renderTester();
    typePass();
    fireEvent.click(parentButton());
    await screen.findByText("The My kids page");
    const stored = [...Object.values(localStorage), ...Object.values(sessionStorage)].join(" ");
    expect(stored).not.toContain(PASS);
    expect(window.location.href).not.toContain(PASS);
  });

  it("asks for the pass before sending anything", async () => {
    const { logins } = renderTester();
    fireEvent.click(parentButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Paste the tester pass first.");
    expect(logins()).toHaveLength(0);
  });

  it("gives the old page title back when you leave", () => {
    document.title = "Show ME";
    const { unmount } = renderTester();
    expect(document.title).toBe("Tester sign-in");
    unmount();
    expect(document.title).toBe("Show ME");
  });

  it("the same message twice is a new alert, so a screen reader says it again", async () => {
    renderTester();
    fireEvent.click(parentButton());
    const first = await screen.findByRole("alert");
    fireEvent.click(parentButton());
    await waitFor(() => expect(screen.getByRole("alert")).not.toBe(first));
    expect(screen.getByRole("alert")).toHaveTextContent("Paste the tester pass first.");
  });

  it("a wrong or old pass: says so, marks the box, and says it again on a second try", async () => {
    const { logins } = renderTester(() => ({ status: 401, data: { message: "Invalid test login secret" } }));
    typePass();
    fireEvent.click(parentButton());
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That pass didn't work. It may have run out. Copy a new one from QA Wolf.");
    expect(screen.getByLabelText("Tester pass")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Tester pass")).toHaveAccessibleDescription("That pass didn't work. It may have run out. Copy a new one from QA Wolf.");

    // The same message again is cleared first, so a screen reader says it again
    fireEvent.click(parentButton());
    await waitFor(() => expect(logins()).toHaveLength(2));
    expect(await screen.findByRole("alert")).toHaveTextContent("That pass didn't work.");
  });

  it.each([
    [409, "This tester is still being removed. Check Start clean and try again."],
    [429, "Too many sign-ins just now. Wait a minute and try again."],
    [400, "That didn't work. Try again."],
    [500, "That didn't work. Try again."],
  ])("a %i says what to do", async (status, words) => {
    renderTester(() => ({ status }));
    typePass();
    fireEvent.click(parentButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
  });

  it("a press while signing in waits: one request, and the buttons keep the keyboard", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((done) => (release = done));
    const { logins } = renderTester(async () => {
      await held;
      return 200;
    });
    typePass();
    parentButton().focus();
    fireEvent.click(parentButton());
    await waitFor(() => expect(parentButton()).toHaveAttribute("aria-disabled", "true"));
    expect(studentButton()).toHaveAttribute("aria-disabled", "true");
    expect(parentButton()).toHaveFocus();
    fireEvent.click(parentButton());
    fireEvent.click(studentButton());
    expect(logins()).toHaveLength(1);
    await act(async () => release());
    expect(await screen.findByText("The My kids page")).toBeInTheDocument();
  });
});
