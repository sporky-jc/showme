import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Privacy from "./Privacy";
import { CONTACT_EMAIL } from "../contact";
import { renderWithApp, type Outcome } from "../test/testUtils";

const PARTS = [
  "What we keep about your kid",
  "What we keep about you",
  "What kids write",
  "Who can see what",
  "Computer helpers",
  "Other companies",
  "On your device",
  "Deleting",
  "If you write to us",
  "Students who sign in with Google",
  "Changes",
];

// `lit`: the senseHighlights feature (see features.ts), off in production
// and on for staging
// `classCodes`: family sign-up, on for staging and off in production
const renderPrivacy = (lit = false, classCodes = true) => {
  const respond = vi.fn(() => 200 as const);
  const features = { senseHighlights: lit, senseCoach: false, classCodes, secondLook: false };
  const session = { checked: true, featuresAnswered: true, featuresKnown: true };
  const view = renderWithApp(<Privacy />, { state: { user: {}, features, session }, route: "/privacy", respond });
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

  it.each([false, true])("is words only: no request, no picture, no script, no link but the address (sense highlights: %s)", (lit) => {
    const { respond, container } = renderPrivacy(lit);
    expect(respond).not.toHaveBeenCalled();
    expect(container.querySelectorAll("img, picture, video, iframe, script")).toHaveLength(0);
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([`mailto:${CONTACT_EMAIL}`]);
  });

  // The address is the link's own words, so it can be read and copied where
  // no mail app opens (a school computer)
  it("says where to write, without opening a part, and what happens to an email", () => {
    const { container } = renderPrivacy();
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toBeVisible();
    expect(container).not.toHaveTextContent("There is no address");
    expect(container).toHaveTextContent("Your email address, the name on your email and what you wrote stay in our mailbox, which is with Google");
    expect(container).toHaveTextContent("You can ask us to delete your emails.");
    // Never "write from your address": a "from" line can be faked
    expect(container).toHaveTextContent("we write to the email it was signed up with and wait for an answer from there");
  });

  // Only Scribbles reading every sentence is promised: never that a person
  // reads or decides, or that a worry gets a person's review
  // (tasks/claude-privacy-scribbles-plan.md)
  it("promises only that Scribbles reads every sentence", () => {
    const { container } = renderPrivacy();
    const words = container.textContent!;
    expect(words).toContain(
      "Scribbles reads every sentence before it can show in the Gallery. Scribbles is our name for whoever reads: a person at Show ME, computer models, or both."
    );
    expect(words).toContain("may decide what goes in the Gallery");
    for (const promise of ["A person reads", "A person at Show ME reads", "A person always decides", "the person who reads", "worried us", "No person checks"]) {
      expect(words).not.toContain(promise);
    }
  });

  // The lines task 18 promised this page would say (tasks/family-sign-up-plan.md)
  it("says what removing and deleting do", () => {
    const { container } = renderPrivacy();
    const words = container.textContent!;
    expect(words).toContain("Nothing changes for 7 days");
    expect(words).toContain("a waiting sentence our checks held back");
    expect(words).toContain("and sometimes earlier words of it. They stay with no name on them");
    expect(words).toContain("For 30 days after that we keep a scrambled copy of your Google account id");
    expect(words).toContain("The server's logs still hold account ids until they run out.");
    // The logs can hold more than ids in rare error lines: the page makes no promise about that
    expect(words).not.toContain("No names and no words");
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
    for (const company of ["Google", "MongoDB Atlas", "Netlify", "Cloudflare", "Groq", "Grafana", "Google Fonts", "GitHub"]) expect(words).toContain(company);
  });

  // The "Are you Mia?" check (gate.ts), and the students My kids is not for
  it("tells of the tab's mark, and how a student who signs in with Google deletes their account", () => {
    const { container } = renderPrivacy();
    expect(container).toHaveTextContent("Who is signed in, until Log out: their account id");
    expect(container).toHaveTextContent("a mark in that tab with their account id");
    expect(container).not.toHaveTextContent("have no button to delete their account");
    expect(container).toHaveTextContent("A student who signs in with Google can delete their account on My sentences.");
    expect(container).toHaveTextContent("the account waits for it, up to 30 more days");
    expect(container).toHaveTextContent("any sentence still waiting when their account is deleted");
  });

  it("opens at the top, with its name in focus", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    renderPrivacy();
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toHaveFocus();
  });

  // Every word on the page is a promise. A change to any of them shows up
  // here, to be made on purpose (and read by the owner).
  // With sense highlights on, so every line is here; the test below says
  // what goes without them.
  it("says exactly the words that were agreed", () => {
    const { container } = renderPrivacy(true);
    expect(container.textContent).toMatchSnapshot();
  });

  // Where sense highlights are off (production), no model picks sense words,
  // so the page doesn't say so. Nothing else on it differs.
  it("speaks of sense words lighting up only where sense highlights are on", () => {
    const line =
      "For sentences already in the Gallery, computer models may also pick out the sense words that light up there. Those picks are not checked.";
    const off = renderPrivacy();
    const wordsOff = off.container.textContent!;
    off.unmount();
    const wordsOn = renderPrivacy(true).container.textContent!;
    expect(wordsOff).not.toContain("light up");
    expect(wordsOn).toContain(line);
    expect(wordsOn.replace(line, "")).toBe(wordsOff);
  });

  // The page is live in production whether family sign-up is on or off
  it.each([true, false])("always has an address to write to (family sign-up on: %s)", (on) => {
    renderPrivacy(false, on);
    expect(CONTACT_EMAIL).toContain("@");
    expect(screen.getByRole("link", { name: CONTACT_EMAIL })).toBeVisible();
  });
});

// Production: students sign in with Google, and there are no families
// (tasks/claude-privacy-production-plan.md)
describe("Privacy while family sign-up is off", () => {
  const words = () => renderPrivacy(false, false).container.textContent!;

  it("says exactly the words that were agreed", () => {
    expect(words()).toMatchSnapshot();
  });

  it("says nothing of families, badges or picked names", () => {
    expect(words()).not.toMatch(/famil|badge|my kids|secret word|picked name|brave otter|your kid|birth|sense word/i);
  });

  it("is plain that a real name is kept, and who sees it", () => {
    const said = words();
    expect(said).toContain("We keep the first name, last name, email and account id that Google gives us.");
    expect(said).toContain("with the student's first name and the first letter of their last name. Anyone can open the Gallery.");
    expect(said).toContain("with the student's whole name");
    expect(said).toContain("any sentence still waiting to be checked when the account is deleted");
    expect(said).not.toContain("never ask");
  });

  it("promises only that Scribbles reads every sentence", () => {
    const said = words();
    expect(said).toContain("Scribbles reads every sentence before it can show in the Gallery.");
    expect(said).toContain("may decide what goes in the Gallery");
    for (const promise of ["A person reads", "A person at Show ME reads", "A person always decides", "worried us"]) expect(said).not.toContain(promise);
  });

  it("asks for nothing, and opens at the top with its name in focus", () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const { respond, container } = renderPrivacy(false, false);
    expect(respond).not.toHaveBeenCalled();
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toHaveFocus();
  });
});

describe("Privacy before the site knows whether family sign-up is on", () => {
  const renderUnknown = (featuresAnswered: boolean, respond: () => Outcome | Promise<Outcome> = () => 200) =>
    renderWithApp(<Privacy />, { state: { user: {}, session: { checked: true, featuresAnswered } }, route: "/privacy", respond });

  it("waits, with neither page's words", () => {
    const { container } = renderUnknown(false);
    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("Google gives us");
  });

  it("says it couldn't load, and Try again brings the right words, with the title in focus", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    let outcome: Outcome = "offline";
    const respond = vi.fn(() => outcome);
    const { container } = renderUnknown(true, respond);
    const user = userEvent.setup();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load this page.");
    expect(container).not.toHaveTextContent("Google gives us");

    // Still offline: it says so again
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    // An answer that isn't ours (a Wi-Fi sign-in page) says nothing either
    outcome = { status: 200, data: "<html></html>" };
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("Google gives us");

    outcome = { status: 200, data: { senseHighlights: false, senseCoach: false, classCodes: true, secondLook: false } };
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "What we keep about your kid" })).toBeInTheDocument());
    expect(screen.getByRole("heading", { level: 1, name: "Privacy" })).toHaveFocus();
  });
});
