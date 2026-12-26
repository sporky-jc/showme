import { describe, expect, it } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router";
import type { InternalAxiosRequestConfig } from "axios";
import Frame from "./Frame";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";
import type { OwnSentence, TellSentence } from "../api/types";

// Pick a frame: after a sentence is approved, its author picks the color of
// its picture's frame in the gallery.

const ada = { id: "g-ada", firstName: "Ada", lastName: "Lovelace" };

const tells: TellSentence[] = [1, 2].map((day) => ({
  key: day,
  id: `day${day}`,
  technique: "senses",
  title: `Day ${day}`,
  tell: `Tell ${day}`,
  image: `/day${day}.jpg`,
}));

const approved: OwnSentence = {
  _id: "s1",
  title: "day1",
  tell: "Tell 1",
  show: "Rain drummed on the roof.",
  approved: true,
  toRedo: false,
  createdAt: "2026-11-01T00:00:00.000Z",
};
const waiting: OwnSentence = { ...approved, _id: "s2", title: "day2", approved: false };

const renderFrame = ({
  route = "/Frame/s1",
  mine = [approved, waiting],
  save,
  user = ada,
}: {
  route?: string;
  mine?: OwnSentence[];
  save?: () => Outcome;
  user?: object;
} = {}) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const view = renderWithApp(
    <Routes>
      <Route path="/Frame/:id" element={<Frame />} />
      <Route path="/Gallery" element={<p>The gallery</p>} />
      <Route path="*" element={<p>Another page</p>} />
    </Routes>,
    {
      state: { user, tellsentences: tells, usersentences: [] },
      route,
      respond: (config) => {
        requests.push(config);
        if (config.url === "/MyPage") return { status: 200, data: mine };
        if (config.url?.endsWith("/look")) {
          if (save) return save();
          const sentence = mine.find((s) => config.url === `/MyPage/${s._id}/look`);
          return { status: 200, data: { ...sentence, look: JSON.parse(config.data) } };
        }
        if (config.url === "/Login") return { status: 200, data: ada };
        return 200;
      },
    }
  );
  const picks = () => requests.filter((r) => r.url?.endsWith("/look"));
  return { ...view, picks };
};

const colors = () => screen.findByRole("group", { name: "Frame color" });
const preview = () => screen.getByRole("region", { name: "How it looks in the gallery" });
const previewFrame = () => preview().querySelector(".paper-gallery__card") as HTMLElement;

describe("Pick a frame", () => {
  it("offers the four frames, starting on Grape for a sentence with none", async () => {
    renderFrame();

    const group = await colors();
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((radio) => radio.closest("label")?.textContent)).toEqual([
      "Grape",
      "Watermelon",
      "Ocean",
      "Sunshine",
    ]);
    expect(within(group).getByRole("radio", { name: "Grape" })).toBeChecked();
    expect(screen.getByRole("heading", { level: 1, name: "Pick a frame" })).toBeInTheDocument();
  });

  it("lets the student press Scribbles for a tip, after the heading, and a press saves nothing", async () => {
    const user = userEvent.setup();
    const { picks } = renderFrame();
    await colors();

    const heading = screen.getByRole("heading", { level: 1, name: "Pick a frame" });
    const scribbles = screen.getByRole("button", { name: "Scribbles the pencil" });
    expect(scribbles).toHaveAccessibleDescription("Press him for a tip.");
    // Tab and a screen reader reach the heading first
    expect(heading.compareDocumentPosition(scribbles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tip = document.querySelector(".paper-frame__talk .paper-bubble__tip")!;
    expect(tip).toHaveAttribute("aria-live", "polite");
    expect(tip).toBeEmptyDOMElement();

    await user.click(scribbles);
    expect(tip).toHaveTextContent("Pick a color that goes with your picture.");
    await user.click(scribbles);
    expect(tip).toHaveTextContent("Try each one and see which you like.");
    await user.click(scribbles);
    expect(tip).toHaveTextContent("You can pick a new frame later.");
    await user.click(scribbles);
    expect(tip).toHaveTextContent("Pick a color that goes with your picture.");
    expect(picks()).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1, name: "Pick a frame" })).toBeInTheDocument();
  });

  it("starts on the frame the sentence already has", async () => {
    renderFrame({ mine: [{ ...approved, look: { frame: "teal" } }] });

    expect(within(await colors()).getByRole("radio", { name: "Ocean" })).toBeChecked();
  });

  // The browser keeps only the last name's first letter between visits
  // (persistConfig.ts): the card reads the same from that
  it("shows the same name on the card from what the browser kept", async () => {
    renderFrame({ user: { ...ada, lastName: "L" } });
    await colors();

    expect(within(preview()).getByText("Ada L.")).toBeInTheDocument();
  });

  it("shows the card as the gallery will, in the frame being tried", async () => {
    const user = userEvent.setup();
    renderFrame();
    await colors();

    // Its sense words lit up, as in the gallery
    expect(preview().querySelector(".paper-gallery__show")).toHaveTextContent("Rain drummed on the roof.");
    // First name and last initial, as in the gallery
    expect(within(preview()).getByText("Ada L.")).toBeInTheDocument();
    expect(previewFrame().style.getPropertyValue("--frame-color")).toBe("var(--paper-frame-violet)");

    await user.click(screen.getByRole("radio", { name: "Sunshine" }));

    expect(previewFrame().style.getPropertyValue("--frame-color")).toBe("var(--paper-frame-sun)");
  });

  it("saves the pick and opens the gallery", async () => {
    const user = userEvent.setup();
    const { picks } = renderFrame();
    await user.click(within(await colors()).getByRole("radio", { name: "Watermelon" }));

    await user.click(screen.getByRole("button", { name: "Hang it in the gallery" }));

    expect(await screen.findByText("The gallery")).toBeInTheDocument();
    expect(picks()).toHaveLength(1);
    expect(picks()[0].method).toBe("put");
    expect(picks()[0].url).toBe("/MyPage/s1/look");
    expect(JSON.parse(picks()[0].data)).toEqual({ frame: "coral" });
  });

  it("says so, and stays, when the pick isn't saved", async () => {
    const user = userEvent.setup();
    renderFrame({ save: () => 500 });
    await colors();

    await user.click(screen.getByRole("button", { name: "Hang it in the gallery" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't save your frame. Check your internet connection, then try again."
    );
    expect(screen.queryByText("The gallery")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hang it in the gallery" })).toBeEnabled();
  });

  it("passes on the server's words when there were too many tries", async () => {
    const user = userEvent.setup();
    renderFrame({
      save: () => ({ status: 429, data: { message: "Too many tries. Wait a minute, then try again." } }),
    });
    await colors();

    await user.click(screen.getByRole("button", { name: "Hang it in the gallery" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries. Wait a minute, then try again.");
  });

  it("has nothing to pick for a sentence that isn't in the gallery yet", async () => {
    const { picks } = renderFrame({ route: "/Frame/s2" });

    // It may tell of being hurt: no promise of the gallery (see Write.tsx)
    expect(
      await screen.findByText(
        "There's no frame to pick for this sentence right now. You can come back later and look in My sentences."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/in the gallery|approves/)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Frame color" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to My sentences" })).toHaveAttribute("href", "/MySentences");
    expect(picks()).toHaveLength(0);
  });

  it("or for a sentence that isn't theirs", async () => {
    renderFrame({ route: "/Frame/someone-else" });

    expect(await screen.findByText(/no frame to pick for this sentence/)).toBeInTheDocument();
  });

  it("asks a signed-out visitor to sign in", async () => {
    renderFrame({ user: {} });

    await waitFor(() => expect(screen.queryByRole("group", { name: "Frame color" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Pick a frame" })).toBeInTheDocument();
  });

  // Signing in on this page stays here (Login.tsx)
  it("offers the frames again once the same student signs back in", async () => {
    const { store } = renderFrame();
    await colors();
    act(() => void store.dispatch({ type: "LOGOUT" }));
    expect(screen.getByText("Sign in to pick a frame for your sentence.")).toBeInTheDocument();

    act(() => void store.dispatch({ type: "FIND_USER", payload: ada }));

    expect(await colors()).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Rain drummed on the roof.");
  });

  it("shows someone else who signs in there nothing of the first student's", async () => {
    const mine = [approved, waiting];
    const { store } = renderFrame({ mine });
    await colors();
    act(() => void store.dispatch({ type: "LOGOUT" }));
    // The list the server sends now is the next student's own, still empty
    mine.length = 0;
    act(() => void store.dispatch({ type: "FIND_USER", payload: { id: "g-bo", firstName: "Bo", lastName: "Diaz" } }));
    // Not even for a moment, while the new list is on its way
    expect(screen.queryByText(/Rain drummed/)).not.toBeInTheDocument();

    expect(await screen.findByText(/no frame to pick for this sentence/)).toBeInTheDocument();
    expect(screen.queryByText(/Rain drummed/)).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Frame color" })).not.toBeInTheDocument();
  });
});

// A save that ends after the student has gone somewhere else
describe("A slow save", () => {
  const second: OwnSentence = { ...approved, _id: "s3", title: "day2" };
  const bo = { id: "g-bo", firstName: "Bo", lastName: "Diaz" };

  // Presses "Hang it in the gallery" on s1's page, with the answer held back
  const press = async () => {
    const user = userEvent.setup();
    let answer!: (outcome: Outcome) => void;
    const { store } = renderWithApp(
      <>
        <Link to="/Write">Write</Link>
        <Link to="/Frame/s1">First frame</Link>
        <Link to="/Frame/s3">Second frame</Link>
        <Routes>
          <Route path="/Frame/:id" element={<Frame />} />
          <Route path="/Gallery" element={<p>The gallery</p>} />
          <Route path="/Write" element={<textarea aria-label="My sentence" />} />
        </Routes>
      </>,
      {
        state: { user: ada, tellsentences: tells, usersentences: [] },
        route: "/Frame/s1",
        respond: (config) => {
          if (config.url === "/MyPage") return { status: 200, data: [approved, second] };
          if (config.url?.endsWith("/look")) return new Promise((resolve) => (answer = resolve));
          return 200;
        },
      }
    );
    await user.click(within(await colors()).getByRole("radio", { name: "Ocean" }));
    await user.click(screen.getByRole("button", { name: "Hang it in the gallery" }));
    // Lets the answer in, and everything it sets off
    const finish = (outcome: Outcome) =>
      act(async () => {
        answer(outcome);
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    return { user, store, finish };
  };
  const saved: Outcome = { status: 200, data: { ...approved, look: { frame: "teal" } } };
  const noGallery = () => expect(screen.queryByText("The gallery")).not.toBeInTheDocument();

  it("opens the gallery for a student who waits", async () => {
    const { finish } = await press();
    noGallery();
    await finish(saved);

    expect(screen.getByText("The gallery")).toBeInTheDocument();
  });

  it("leaves a student who went to Write there, with their words and their new frame", async () => {
    const { user, store, finish } = await press();
    await user.click(screen.getByRole("link", { name: "Write" }));
    await user.type(screen.getByLabelText("My sentence"), "Rain ticked");
    await finish(saved);

    noGallery();
    expect(screen.getByLabelText("My sentence")).toHaveValue("Rain ticked");
    expect(store.getState().usersentences.find(({ _id }) => _id === "s1")?.look).toEqual({ frame: "teal" });
  });

  it("leaves the next student where they are", async () => {
    const { user, store, finish } = await press();
    await user.click(screen.getByRole("link", { name: "Write" }));
    act(() => void store.dispatch({ type: "FIND_USER", payload: bo }));
    await finish(saved);

    noGallery();
  });

  it("leaves the next student alone on the same frame page too", async () => {
    const { store, finish } = await press();
    act(() => void store.dispatch({ type: "FIND_USER", payload: bo }));
    await finish(saved);

    noGallery();
  });

  it("leaves a student who came back to the same page there", async () => {
    const { user, finish } = await press();
    await user.click(screen.getByRole("link", { name: "Write" }));
    await user.click(screen.getByRole("link", { name: "First frame" }));
    await colors();
    await finish(saved);

    noGallery();
    expect(within(await colors()).getByRole("radio", { name: "Ocean" })).toBeChecked();
  });

  it.each([
    ["saved", saved],
    ["not saved", 500],
  ])("says and does nothing on another sentence's frame page (%s)", async (_, outcome) => {
    const { user, finish } = await press();
    await user.click(screen.getByRole("link", { name: "Second frame" }));

    // Its own frame, not the color tried for the first sentence
    expect(within(await colors()).getByRole("radio", { name: "Grape" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Hang it in the gallery" })).toBeEnabled();
    await finish(outcome);

    noGallery();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await colors()).toBeInTheDocument();
  });
});
