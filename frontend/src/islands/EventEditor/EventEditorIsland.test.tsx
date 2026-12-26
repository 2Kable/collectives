import "@testing-library/jest-dom/vitest";
import { apiClient } from "@/api/client";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import EventEditorIsland from "./EventEditorIsland";
import { draft, leader, props } from "./fixtures";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getAllByRole("button", { name })[0]);
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const retitle = (title: string) => {
  click("Pointe Percée");
  fireEvent.change(screen.getByRole("textbox", { name: "Titre" }), { target: { value: title } });
};

function refusal(status: number, data: unknown) {
  return new AxiosError("refused", "ERR", undefined, undefined, {
    status,
    data,
  } as AxiosResponse);
}

describe("start and guide", () => {
  const empty = draft({ title: "", activityIds: [], start: null, end: null });
  const fresh = props({
    mode: "new",
    eventId: null,
    draft: empty,
    pastEvents: [
      {
        id: 3,
        title: "Lac de Peyre",
        start: "2026-06-21T08:00",
        activityIconUrl: null,
        activityName: "Randonnée montagne",
        duplicateUrl: "/collectives/3/duplicate",
      },
    ],
  });

  it("links to the duplication of past events", () => {
    render(<EventEditorIsland {...fresh} />);
    expect(screen.getByRole("link", { name: /Lac de Peyre/ })).toHaveAttribute(
      "href",
      "/collectives/3/duplicate",
    );
    const search = screen.getByLabelText("Chercher une sortie");
    fireEvent.change(search, { target: { value: "montagne" } });
    expect(screen.getByRole("link", { name: /Lac de Peyre/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "zz" } });
    expect(screen.getByText("Aucune sortie trouvée.")).toBeInTheDocument();
  });

  it("offers to start from scratch before the past events", () => {
    render(<EventEditorIsland {...fresh} />);
    const button = screen.getByRole("button", { name: "Partir de zéro" });
    const search = screen.getByLabelText("Chercher une sortie");
    expect(button.compareDocumentPosition(search)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("only offers to start from scratch without past events", () => {
    render(<EventEditorIsland {...fresh} pastEvents={[]} />);
    expect(screen.getByRole("button", { name: "Partir de zéro" })).toBeInTheDocument();
    expect(screen.queryByText(/Repartez d'une sortie/)).not.toBeInTheDocument();
  });

  it("tells what is missing once before going on", async () => {
    render(<EventEditorIsland {...fresh} />);
    click("Partir de zéro");
    expect(heading()).toBe("Que proposez-vous ?");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    click("Continuer");
    expect(screen.getByRole("alert")).toHaveTextContent("Choisissez une activité");
    expect(heading()).toBe("Que proposez-vous ?");
    click("Continuer");
    expect(heading()).toBe("Qui encadre ?");
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
    click("Retour");
    expect(heading()).toBe("Que proposez-vous ?");
  });

  it("ends on the adjust screen, without a list of changes", () => {
    render(<EventEditorIsland {...fresh} />);
    click("Partir de zéro");
    fireEvent.click(screen.getByRole("button", { name: /Relecture/ }));
    expect(heading()).toBe("Nouvelle sortie");
    expect(screen.getAllByRole("button", { name: "Publier" }).length).toBeGreaterThan(0);
    expect(screen.queryByText("Aucun changement")).not.toBeInTheDocument();
  });
});

describe("adjust screen", () => {
  it("searches leaders with the filters of the event and adds one", async () => {
    const found = { id: 7, name: "Marc D.", avatarUrl: "/a", activityIds: [1] };
    const get = vi.spyOn(apiClient, "get").mockResolvedValue({ data: [found] });
    render(<EventEditorIsland {...props()} />);
    click("Aurélie P.");
    click("Ajouter un encadrant");
    fireEvent.change(screen.getByRole("textbox", { name: "Rechercher un encadrant" }), {
      target: { value: "Ma" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Ajouter" }));
    const params = get.mock.calls[0][1]?.params as URLSearchParams;
    expect(params.toString()).toBe("q=Ma&etype=1&aid=1&eid=1");
    expect(screen.getByRole("button", { name: "Retirer Marc D." })).toBeInTheDocument();
  });

  it("opens a setting, lists the change and restores it", async () => {
    render(<EventEditorIsland {...props()} />);
    retitle("Autre sortie");
    expect(screen.getByRole("heading", { name: "1 modification" })).toBeInTheDocument();
    click("Rétablir : Titre");
    expect(screen.getByRole("heading", { name: "Rien à enregistrer" })).toBeInTheDocument();
  });

  it("closes the open setting with Escape and gives the focus back", async () => {
    render(<EventEditorIsland {...props()} />);
    const row = screen.getByRole("button", { name: /^Labels/ });
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(screen.getByRole("button", { name: "Mobilité douce" }), { key: "Escape" });
    expect(row).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("opens the section refused by the server and shows its message", async () => {
    const post = vi
      .spyOn(apiClient, "post")
      .mockRejectedValue(
        refusal(422, { errors: [{ section: "tags", message: "Trop de labels." }] }),
      );
    render(<EventEditorIsland {...props()} />);
    retitle("Autre sortie");
    click("Enregistrer");
    expect(await screen.findByText("Trop de labels.", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Labels/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(post).toHaveBeenCalledOnce();
  });

  it("keeps the draft after a network failure and allows retrying", async () => {
    const post = vi.spyOn(apiClient, "post").mockRejectedValue(new AxiosError("Network Error"));
    render(<EventEditorIsland {...props()} />);
    retitle("Autre sortie");
    click("Enregistrer");
    expect(await screen.findAllByText(/Vos saisies sont conservées/)).not.toHaveLength(0);
    expect(screen.getByRole("textbox", { name: "Titre" })).toHaveValue("Autre sortie");
    click("Enregistrer");
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
  });

  it("disables the save button while saving", () => {
    vi.spyOn(apiClient, "post").mockReturnValue(new Promise(() => {}));
    render(<EventEditorIsland {...props()} />);
    retitle("Autre sortie");
    click("Enregistrer");
    for (const button of screen.getAllByRole("button", { name: "Enregistrement…" })) {
      expect(button).toBeDisabled();
    }
  });

  it("asks before cancelling the event", () => {
    const post = vi.spyOn(apiClient, "post").mockReturnValue(new Promise(() => {}));
    render(<EventEditorIsland {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Statut/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Annulée/ }));
    click("Enregistrer");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("4 inscrits recevront un e-mail");
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Annuler la sortie" }));
    expect(post).toHaveBeenCalledOnce();
  });

  it("refuses Pending once there are payments", () => {
    render(<EventEditorIsland {...props({ hasPayments: true })} />);
    fireEvent.click(screen.getByRole("button", { name: /^Statut/ }));
    expect(screen.getByRole("radio", { name: /En attente/ })).toBeDisabled();
  });

  it("warns before leaving with unsaved changes only", () => {
    render(<EventEditorIsland {...props()} />);
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leave()).toBe(false);
    retitle("Autre sortie");
    expect(leave()).toBe(true);
  });
});

describe("duplication", () => {
  const copy = props({
    mode: "duplicate",
    eventId: null,
    source: { id: 3, title: "Avant", start: "2026-01-17T08:00", end: "2026-01-17T17:00" },
    draft: draft({ title: "", start: null, end: null }),
  });

  it("opens the date editor and marks the missing words, without an error message yet", () => {
    render(<EventEditorIsland {...copy} />);
    const date = screen.getByRole("button", { name: "quelle date ?" });
    expect(date).toHaveAttribute("aria-expanded", "true");
    expect(date).toHaveClass("is-invalid");
    expect(screen.getByRole("button", { name: "quel titre ?" })).toHaveClass("is-invalid");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Changer de modèle" })).toHaveAttribute(
      "href",
      "/collectives/add",
    );
  });

  it("shows the times of the source and applies them to the chosen date", () => {
    const source = { id: 3, title: "Avant", start: "2026-01-23T20:28", end: "2026-01-26T04:28" };
    render(<EventEditorIsland {...copy} source={source} />);
    const time = (id: string) => document.getElementById(`${id}-time`)?.closest(".p-dropdown");
    expect(screen.getByRole("button", { name: "quelle date ?" })).toBeInTheDocument();
    expect(time("ee-start")).toHaveTextContent("20h28");
    expect(time("ee-end")).toHaveTextContent("4h28");

    const start = screen.getByLabelText("Début (rendez-vous)", { selector: "input" });
    fireEvent.input(start, { target: { value: "06/02/2027" } });

    expect(screen.getByLabelText("Fin", { selector: "input" })).toHaveValue("09/02/2027");
    expect(time("ee-start")).toHaveTextContent("20h28");
    expect(time("ee-end")).toHaveTextContent("4h28");
  });

  it("does not offer to cancel a new event", () => {
    render(<EventEditorIsland {...copy} />);
    fireEvent.click(screen.getByRole("button", { name: /^Statut/ }));
    expect(screen.getByRole("radio", { name: /En attente/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Annulée/ })).not.toBeInTheDocument();
  });
});

describe("photo", () => {
  const choose = (size: number) => {
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    Object.defineProperty(file, "size", { value: size });
    fireEvent.change(screen.getByLabelText("Photo", { selector: "input" }), {
      target: { files: [file] },
    });
  };

  it("accepts up to the server limit", () => {
    URL.createObjectURL = () => "blob:photo";
    URL.revokeObjectURL = () => {};
    render(<EventEditorIsland {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: /^Photo/ }));
    choose(6_000_000);
    expect(screen.getByRole("alert")).toHaveTextContent("Cette photo dépasse 4,8 Mo.");
    choose(3_000_000);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Couverture de la sortie" })).toBeInTheDocument();
  });

  it("explains a request the server finds too large", async () => {
    vi.spyOn(apiClient, "post").mockRejectedValue(refusal(413, ""));
    render(<EventEditorIsland {...props()} />);
    retitle("Autre sortie");
    click("Enregistrer");
    expect(await screen.findAllByText(/choisissez une photo plus légère/)).not.toHaveLength(0);
  });
});

describe("errors", () => {
  it("ignores the sections the club has switched off", () => {
    const post = vi.spyOn(apiClient, "post").mockReturnValue(new Promise(() => {}));
    const base = props();
    render(
      <EventEditorIsland
        {...base}
        options={{ ...base.options, paymentsEnabled: false, whatsappEnabled: false }}
        draft={draft({ items: [{ id: null, title: "", prices: [] }], whatsappLink: "nimporte" })}
      />,
    );
    retitle("Autre sortie");
    click("Enregistrer");
    expect(post).toHaveBeenCalledOnce();
  });

  it("counts the points left to correct, and forgets them once corrected", () => {
    render(<EventEditorIsland {...props({ draft: draft({ numOnlineSlots: 12 }) })} />);
    retitle("");
    click("Enregistrer");
    expect(screen.getAllByText("2 points à corriger avant d'enregistrer.")).not.toHaveLength(0);
    // The save opened the first section to correct
    fireEvent.change(screen.getByRole("textbox", { name: "Titre" }), {
      target: { value: "Titre" },
    });
    expect(screen.getAllByText("1 point à corriger avant d'enregistrer.")).not.toHaveLength(0);
    click(/participants/);
    fireEvent.change(screen.getByRole("textbox", { name: "Places en ligne" }), {
      target: { value: "5" },
    });
    expect(screen.queryByText(/à corriger avant/)).not.toBeInTheDocument();
  });
});

describe("main leader", () => {
  it("can remove the former one after choosing another", () => {
    const leaders = [leader(1, "all"), leader(2, "all", "Marc D.")];
    render(<EventEditorIsland {...props({ draft: draft({ leaders }) })} />);
    click("Aurélie P. et Marc D.");
    expect(screen.queryByRole("button", { name: "Retirer Aurélie P." })).not.toBeInTheDocument();
    click("Nommer Marc D. responsable");
    click("Retirer Aurélie P.");
    expect(screen.getByRole("button", { name: "Marc D." })).toBeInTheDocument();
  });
});
