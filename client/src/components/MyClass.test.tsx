import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { InternalAxiosRequestConfig } from "axios";
import MyClass from "./MyClass";
import { renderWithApp } from "../test/testUtils";
import type { Outcome } from "../test/testUtils";

// My class on the Teacher page: only the site's owner gets an answer, so
// only the owner sees it. The owner makes a class and adds kids; the app
// picks each kid's name and secret words.

const room = (kids: { id: string; name: string }[] = []) => ({ _id: "c1", code: "BCD234", name: "Room 12", grade: "5", kids });
const otter = { id: "kid-1", name: "Brave Otter" };
const fox = { id: "kid-2", name: "Quiet Fox" };

const renderClass = (respond: (config: InternalAxiosRequestConfig) => Outcome | undefined = () => undefined, classes: unknown = [room([otter])]) => {
  const requests: InternalAxiosRequestConfig[] = [];
  const onSaid = vi.fn();
  renderWithApp(<MyClass onSaid={onSaid} />, {
    respond: (config) => {
      requests.push(config);
      const own = respond(config);
      if (own !== undefined) return own;
      if (config.method === "get" && config.url === "/Admin/classes") return { status: 200, data: classes };
      return 404;
    },
  });
  const sent = () => requests.filter((r) => r.method !== "get" || r.url !== "/Admin/classes").map((r) => `${r.method} ${r.url}`);
  return { onSaid, sent, requests };
};

describe("MyClass", () => {
  it("shows nothing to a teacher who isn't the owner", async () => {
    const { requests } = renderClass(() => 403);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.queryByRole("heading", { name: "My class" })).not.toBeInTheDocument();
  });

  it("shows nothing when the answer isn't a list of classes", async () => {
    const { requests } = renderClass(undefined, [{ name: "Room 12" }]);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.queryByRole("heading", { name: "My class" })).not.toBeInTheDocument();
  });

  it("shows a class's code and kids, with every secret hidden", async () => {
    renderClass();

    expect(await screen.findByRole("heading", { name: "My class" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "Room 12" });
    expect(within(group).getByText("Grade 5")).toBeInTheDocument();
    expect(within(group).getByText("Class code")).toBeInTheDocument();
    expect(within(group).getByText("BCD234")).toBeInTheDocument();
    expect(within(group).getByText("Brave Otter")).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: "Show secret for Brave Otter" })).toHaveTextContent("Show secret");
    expect(within(group).getByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    // One button a kid until a secret shows, and no form until it's asked for
    expect(screen.queryByRole("button", { name: /New secret/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Class name")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add another class" }));
    expect(screen.getByLabelText("Class name")).toHaveFocus();
  });

  it("makes a class from a name and a grade", async () => {
    const { onSaid, requests } = renderClass(
      (config) => (config.method === "post" && config.url === "/Admin/classes" ? { status: 201, data: room() } : undefined),
      []
    );
    const make = await screen.findByRole("button", { name: "Make a class" });
    // Nothing typed: nothing is sent, and the keyboard goes to the field
    fireEvent.click(make);
    expect(screen.getByLabelText("Class name")).toHaveFocus();
    expect(requests).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("Class name"), { target: { value: " Room 12 " } });
    fireEvent.change(screen.getByLabelText("Grade"), { target: { value: "5" } });
    fireEvent.click(make);

    expect(await screen.findByRole("group", { name: "Room 12" })).toBeInTheDocument();
    expect(JSON.parse(requests[1].data)).toEqual({ name: "Room 12", grade: "5" });
    expect(screen.getByText("Kids sign in with this code, their name and their secret words.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Class name")).not.toBeInTheDocument();
    expect(onSaid).toHaveBeenCalledWith("Room 12 is ready. Its class code is B C D 2 3 4.");
  });

  it("adds a kid with one press, and never asks for a name", async () => {
    const { onSaid, sent, requests } = renderClass((config) =>
      config.method === "post" ? { status: 201, data: room([otter, fox]) } : undefined
    );

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));

    expect(await screen.findByText("Quiet Fox")).toBeInTheDocument();
    expect(sent()).toEqual(["post /Admin/classes/c1/kids"]);
    expect(JSON.parse(requests[1].data)).toEqual({ count: 1 });
    expect(onSaid).toHaveBeenCalledWith("Quiet Fox joined Room 12.");
  });

  it("adds as many kids as How many? says, and no more than the class has room for", async () => {
    const many = Array.from({ length: 31 }, (_, i) => ({ id: `kid-${i}`, name: `Kid ${i}` }));
    const { onSaid, requests } = renderClass((config) => (config.method === "post" ? { status: 201, data: room(many) } : undefined));
    const howMany = await screen.findByLabelText("How many?");

    fireEvent.change(howMany, { target: { value: "99" } });
    expect(screen.getByRole("button", { name: "Add 39 kids" })).toBeInTheDocument();
    fireEvent.change(howMany, { target: { value: "" } });
    expect(screen.getByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    fireEvent.change(howMany, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Add 30 kids" }));

    expect(await screen.findByText("Kid 30")).toBeInTheDocument();
    expect(JSON.parse(requests[1].data)).toEqual({ count: 30 });
    expect(onSaid).toHaveBeenCalledWith("30 kids joined Room 12. It has 31 now.");
  });

  it("prints a slip for each kid, and forgets the secrets when printing is done", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { onSaid, sent } = renderClass((config) =>
      config.url === "/Admin/classes/c1/slips"
        ? { status: 200, data: [{ name: "Brave Otter", secret: "frog map tent" }, { name: "Quiet Fox", secret: "sun jet pond" }] }
        : undefined
    );

    fireEvent.click(await screen.findByRole("button", { name: "Print slips" }));

    const slips = within(await screen.findByRole("list", { name: "Slips for Room 12" })).getAllByRole("listitem");
    expect(slips).toHaveLength(2);
    expect(slips[0]).toHaveTextContent("Class code: BCD234");
    expect(slips[0]).toHaveTextContent("Your name: Brave Otter");
    expect(slips[0]).toHaveTextContent("Your secret words: frog map tent");
    expect(slips[1]).toHaveTextContent("Your secret words: sun jet pond");
    expect(print).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual(["get /Admin/classes/c1/slips"]);
    expect(onSaid).toHaveBeenCalledWith("2 slips are ready to print.");

    fireEvent(window, new Event("afterprint"));

    await waitFor(() => expect(screen.queryByText(/frog map tent/)).not.toBeInTheDocument());
    print.mockRestore();
  });

  it("has nothing to print for a class with no kids", async () => {
    renderClass(undefined, [room()]);

    expect(await screen.findByRole("button", { name: "Add a kid" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Print slips" })).not.toBeInTheDocument();
  });

  it("shows a kid's secret only after Show secret, and hides it again", async () => {
    const { sent } = renderClass((config) =>
      config.url === "/Admin/kids/kid-1/secret" ? { status: 200, data: { secret: "frog map tent" } } : undefined
    );
    await screen.findByText("Brave Otter");
    expect(sent()).toEqual([]);
    expect(screen.queryByText("frog map tent")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show secret for Brave Otter" }));

    expect(await screen.findByText("frog map tent")).toBeInTheDocument();
    expect(sent()).toEqual(["get /Admin/kids/kid-1/secret"]);

    fireEvent.click(screen.getByRole("button", { name: "Hide secret for Brave Otter" }));

    expect(screen.queryByText("frog map tent")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show secret for Brave Otter" })).toBeInTheDocument();
  });

  it("offers New secret beside a shown secret, asks first, then shows the new words", async () => {
    const { onSaid, sent } = renderClass((config) =>
      config.method === "post" ? { status: 200, data: { secret: "sun jet pond" } } : { status: 200, data: config.url === "/Admin/classes" ? [room([otter])] : { secret: "frog map tent" } }
    );

    fireEvent.click(await screen.findByRole("button", { name: "Show secret for Brave Otter" }));
    fireEvent.click(await screen.findByRole("button", { name: "New secret for Brave Otter" }));

    const ask = screen.getByRole("group", { name: "New secret for Brave Otter?" });
    // The keyboard lands on the safe answer, and goes back when it's given
    expect(within(ask).getByRole("button", { name: "Keep the old words" })).toHaveFocus();
    expect(within(ask).getByText("The old words will stop working.")).toBeInTheDocument();
    expect(sent()).toEqual(["get /Admin/kids/kid-1/secret"]);

    fireEvent.click(within(ask).getByRole("button", { name: "Keep the old words" }));
    expect(screen.queryByRole("group", { name: "New secret for Brave Otter?" })).not.toBeInTheDocument();
    expect(screen.getByText("frog map tent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New secret for Brave Otter" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "New secret for Brave Otter" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, new secret" }));

    expect(await screen.findByText("sun jet pond")).toBeInTheDocument();
    expect(sent()).toEqual(["get /Admin/kids/kid-1/secret", "post /Admin/kids/kid-1/secret"]);
    expect(onSaid).toHaveBeenCalledWith("Brave Otter has new secret words.");
  });

  it("says so when a press fails, and changes nothing", async () => {
    renderClass((config) => (config.method === "post" ? "offline" : config.url?.includes("/secret") ? 500 : undefined));

    fireEvent.click(await screen.findByRole("button", { name: "Add a kid" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work.");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Print slips" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show secret for Brave Otter" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(screen.getByRole("button", { name: "Show secret for Brave Otter" })).toBeEnabled();
  });
});
