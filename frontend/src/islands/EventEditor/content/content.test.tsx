import "@testing-library/jest-dom/vitest";
import { apiClient } from "@/api/client";
import type {
  Condition,
  EditorOptions,
  EventDraft,
  EventEditorProps,
  Question,
} from "@/types/eventEditor";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { type ComponentType, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DescriptionSection from "./DescriptionSection";
import PricesSection from "./PricesSection";
import QuestionsSection from "./QuestionsSection";
import RestrictionsSection from "./RestrictionsSection";
import { isAmount, priceText, toAmount } from "./amount";
import { contentErrors, contentIssues } from "./checks";
import type { SectionProps } from "./common";
import { format } from "./format";
import { generateDescription, parseDescription } from "./guided";
import { renderMarkdown } from "./markdown";
import { copyPrices } from "./prices";
import { copyQuestions, newQuestion } from "./questions";
import { searchActivityIds } from "./searchActivities";
import { DRAFT, OPTIONS, PROPS, TEMPLATE, price } from "./testData";
import { descriptionText, pricesText, restrictionsText } from "./text";

// No test reaches a server: the sections load their documents when shown
beforeEach(() => {
  vi.spyOn(apiClient, "get").mockImplementation(() => answer([]));
});
afterEach(() => vi.restoreAllMocks());

const fields = OPTIONS.guidedFields;

/** A section with its own draft, to read what it changes. */
function renderSection(
  Section: ComponentType<SectionProps>,
  initial: Partial<EventDraft> = {},
  props: EventEditorProps = PROPS,
) {
  const draft = { current: { ...DRAFT, ...initial } };
  function Host() {
    const [state, setState] = useState(draft.current);
    draft.current = state;
    return (
      <Section
        draft={state}
        onChange={(patch) => setState((previous) => ({ ...previous, ...patch }))}
        props={props}
        showMissing={false}
      />
    );
  }
  render(<Host />);
  return draft;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const answer = <T,>(data: T) => Promise.resolve({ data } as AxiosResponse<T>);

describe("guided description", () => {
  const values = { observations: "Belle course.", secteur: "", altitude: "2750", field_5: "DVA" };

  it("leaves out the lines of empty fields", () => {
    expect(generateDescription(TEMPLATE, values)).toBe(
      "Belle course.\n\nAltitude max. : 2750m\n\nMatériel requis : DVA",
    );
  });

  it("reads back what it wrote, also with several lines", () => {
    const several = { ...values, observations: "Un.\n\nDeux.", field_5: "\n- DVA\n- Pelle" };
    const text = generateDescription(TEMPLATE, several);
    expect(parseDescription(TEMPLATE, fields, text)).toEqual(several);
  });

  it("accepts a text whose empty labels are still there", () => {
    const text = "Secteur : Aravis\nAltitude max. : m\n\nMatériel requis :";
    expect(parseDescription(TEMPLATE, fields, text)).toMatchObject({
      secteur: "Aravis",
      altitude: "",
    });
  });

  it("refuses a text it would partly lose, and templates without field", () => {
    expect(parseDescription(TEMPLATE, fields, "Secteur : Aravis\nAutre chose")).toBeNull();
    expect(parseDescription(TEMPLATE, [], "")).toBeNull();
  });

  it("writes the description from the fields", () => {
    const draft = renderSection(DescriptionSection, { guided: { values: {} } });
    fireEvent.change(screen.getByLabelText("Altitude max. (m)"), { target: { value: "2000" } });
    expect(draft.current.description).toBe("Altitude max. : 2000m");
  });

  it("only comes back from free text when nothing is lost", () => {
    renderSection(DescriptionSection, { description: "Secteur : Aravis\nAutre chose" });
    expect(screen.getByRole("button", { name: "Fiche guidée" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Secteur : Aravis" },
    });
    click("Fiche guidée");
    expect(screen.getByLabelText("Secteur")).toHaveValue("Aravis");
  });
});

describe("Markdown", () => {
  it("shows typed HTML as text and drops unsafe links", () => {
    const { container } = render(
      <div>{renderMarkdown("<script>x</script> [a](javascript:alert(1)) **b**\nc")}</div>,
    );
    expect(container.querySelector("script, a")).toBeNull();
    expect(container).toHaveTextContent("<script>x</script>");
    expect(container.querySelector("strong")).toHaveTextContent("b");
    expect(container.querySelector("br")).not.toBeNull();
  });

  it("renders titles, lists and tables", () => {
    const { container } = render(
      <div>{renderMarkdown("### T\n\n- a\n- b\n\n| x |\n|---|\n| y |")}</div>,
    );
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("h3")).toHaveTextContent("T");
    expect(container.querySelector("td")).toHaveTextContent("y");
  });

  it("formats the selection", () => {
    expect(format({ value: "a mot b", start: 2, end: 5 }, "bold").value).toBe("a **mot** b");
    expect(format({ value: "un\ndeux", start: 1, end: 5 }, "list").value).toBe("- un\n- deux");
  });
});

describe("summaries", () => {
  it("joins alternatives with ou, refusals and kinds with et", () => {
    const role = { kind: "role", roleId: 2, activityId: null } as const;
    const text = restrictionsText(
      [
        { ...role, invert: false },
        { ...role, invert: false, activityId: 3 },
        { kind: "badge", invert: true, badgeId: 4, activityId: 3, level: 7 },
      ],
      OPTIONS,
    );
    expect(text).toBe(
      "Être encadrant ou être encadrant en ski, et ne pas avoir le badge niveau (rouge) en ski",
    );
    expect(
      restrictionsText(
        [
          { ...role, invert: true },
          { ...role, invert: true, activityId: 3 },
        ],
        OPTIONS,
      ),
    ).toBe("Ne pas être encadrant et ne pas être encadrant en ski");
    expect(restrictionsText([], OPTIONS)).toBe("Ouverte à tous les adhérents");
  });

  it("gives the lowest enabled price and the first line of the description", () => {
    const prices = [price({ amount: "15" }), price({ amount: "9.5" })];
    expect(pricesText([{ id: null, title: "Frais", prices }])).toBe("Frais · à partir de 9,50 €");
    expect(pricesText([])).toBe("Gratuit");
    expect(descriptionText({ ...DRAFT, description: "### Titre\nSuite" })).toBe("Titre");
    expect(descriptionText({ ...DRAFT, guided: { values: {} } })).toBe("Pas encore remplie");
  });
});

describe("checks", () => {
  const items = [{ id: null, title: "", prices: [price({ title: "", amount: "200" })] }];
  const question: Question = { ...newQuestion(), title: "Q" };

  it("lists what the server would refuse", () => {
    const draft = {
      ...DRAFT,
      restrictions: [{ kind: "license" as const, invert: false, categories: [] }],
      items,
      questions: [question],
      whatsappLink: "https://example.org",
    };
    expect(contentErrors(draft, OPTIONS).map((error) => error.section)).toEqual([
      "restrictions",
      "prices",
      "prices",
      "prices",
      "questions",
      "whatsapp",
    ]);
    expect(contentIssues(draft, OPTIONS).filter((issue) => !issue.missing)).toHaveLength(2);
  });

  it("ignores what the club has switched off", () => {
    const off = { ...OPTIONS, paymentsEnabled: false, whatsappEnabled: false };
    expect(contentErrors({ ...DRAFT, items, whatsappLink: "x" }, off)).toEqual([]);
  });
});

describe("restrictions", () => {
  it("adds, inverts and removes a condition, and offers one license only", () => {
    const draft = renderSection(RestrictionsSection);
    expect(screen.getByText(/déjà réservé aux licences J1, J2/)).toBeInTheDocument();
    click("Type de licence");
    click(/T1/);
    expect(draft.current.restrictions).toEqual([
      { kind: "license", invert: false, categories: ["T1"] },
    ]);
    expect(screen.queryByRole("button", { name: "Type de licence" })).not.toBeInTheDocument();
    click("Retirer la condition : Type de licence");
    expect(draft.current.restrictions).toEqual([]);
    expect(screen.getByRole("group", { name: "Ajouter une condition" })).toHaveFocus();
  });

  it("searches the event of a participation condition", async () => {
    vi.spyOn(apiClient, "get").mockImplementation(() =>
      answer([{ id: 9, title: "Initiation", start: "2026-09-06T08:00" }]),
    );
    const draft = renderSection(RestrictionsSection);
    click("Participation à une sortie");
    fireEvent.change(screen.getByLabelText(/Sortie à laquelle/), { target: { value: "Ini" } });
    fireEvent.click(await screen.findByRole("button", { name: /Initiation/ }));
    expect(draft.current.restrictions).toMatchObject([
      { kind: "event", eventId: 9, isLeader: false },
    ]);
  });
});

describe("event search", () => {
  const leader = { id: 1, name: "A", avatarUrl: "" };
  const draft = {
    ...DRAFT,
    activityIds: [],
    leaders: [
      { ...leader, activityIds: [3, 4] },
      { ...leader, id: 2, activityIds: [4, 5] },
    ],
  };

  it("lists first the events of the activities the former form used", () => {
    expect(searchActivityIds(DRAFT)).toEqual([3]);
    expect(searchActivityIds(draft)).toEqual([4]);
    expect(searchActivityIds({ ...draft, multiActivities: true })).toEqual([]);
    const all = [...draft.leaders, { ...leader, id: 3, activityIds: "all" as const }];
    expect(searchActivityIds({ ...draft, leaders: all })).toEqual([]);
  });

  it("sends one aid per activity, and leaves the edited event out", async () => {
    const get = vi.spyOn(apiClient, "get").mockImplementation(() => answer([]));
    renderSection(RestrictionsSection, { activityIds: [3, 4] }, { ...PROPS, eventId: 8 });
    click("Participation à une sortie");
    fireEvent.change(screen.getByLabelText(/Sortie à laquelle/), { target: { value: "Ini" } });
    await screen.findByText("Aucune sortie trouvée.");
    expect(String(get.mock.calls.at(-1)?.[1]?.params)).toBe("q=Ini&eid=8&aid=3&aid=4");
  });
});

describe("prices", () => {
  it("accepts a comma or a dot and keeps a dot", () => {
    expect(toAmount("12,50 ")).toBe("12.50");
    expect([isAmount("12.50"), isAmount("12."), isAmount("-1"), isAmount("1.2.3")]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    const draft = renderSection(PricesSection);
    click("Ajouter un objet");
    expect(screen.getByLabelText("Objet du paiement")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Prix (€)"), { target: { value: "7,5" } });
    expect(draft.current.items[0].prices[0].amount).toBe("7.5");
    expect(screen.getByLabelText("Prix (€)")).toHaveValue("7,5");
  });

  it("does not delete a used price", () => {
    const items = [{ id: 1, title: "Frais", prices: [price({ id: 2, useCount: 3 })] }];
    renderSection(PricesSection, { items });
    expect(screen.getByRole("button", { name: "Supprimer l'objet Frais" })).toBeDisabled();
    click("Modifier le tarif Adulte");
    expect(screen.queryByRole("button", { name: "Supprimer le tarif" })).not.toBeInTheDocument();
  });

  it("replaces by disabling the used prices, and moves the copied dates", () => {
    const present = [
      { id: 1, title: "Frais", prices: [price({ id: 2, useCount: 1 }), price({ id: 3 })] },
      { id: 4, title: "Car", prices: [price({ id: 5 })] },
    ];
    const copied = [{ id: null, title: "frais", prices: [price({ startDate: "2026-12-30" })] }];
    const result = copyPrices(present, copied, true, 3);
    expect(result).toHaveLength(1);
    expect(result[0].prices.map((p) => [p.id, p.enabled, p.startDate])).toEqual([
      [2, false, null],
      [null, true, "2027-01-02"],
    ]);
  });

  it("copies the prices of the chosen event", async () => {
    vi.spyOn(apiClient, "get").mockImplementation((url: string) =>
      url === "/events"
        ? answer([{ id: 9, title: "Initiation", start: "2026-09-06T08:00" }])
        : answer({
            start: "2027-01-10T08:00",
            items: [{ id: null, title: "Frais", prices: [price({ endDate: "2027-01-09" })] }],
            questions: [],
          }),
    );
    const draft = renderSection(PricesSection);
    click("Copier d'une autre sortie");
    fireEvent.change(screen.getByLabelText("Sortie à copier"), { target: { value: "Ini" } });
    fireEvent.click(await screen.findByRole("button", { name: /Initiation/ }));
    click("Copier");
    expect(await screen.findByText("Tarifs copiés.")).toBeInTheDocument();
    expect(draft.current.items[0].prices[0].endDate).toBe("2027-01-15");
  });
});

describe("questions", () => {
  const questions = ["A", "B"].map((title, i) => ({ ...newQuestion(), id: i + 1, title }));

  it("reorders and keeps the focus on the question", () => {
    const draft = renderSection(QuestionsSection, { questions });
    click("Descendre : A");
    expect(draft.current.questions.map((q) => q.title)).toEqual(["B", "A"]);
    // A is last: the button to go down is disabled
    expect(screen.getByRole("button", { name: "Monter : A" })).toHaveFocus();
  });

  it("disables answered questions when replacing", () => {
    const answered = { ...questions[0], answerCount: 2 };
    const result = copyQuestions([answered, questions[1]], [newQuestion()], true);
    expect(result.map((q) => [q.id, q.enabled])).toEqual([
      [1, false],
      [null, true],
    ]);
  });
});

describe("documents", () => {
  const pick = (name: string) =>
    fireEvent.change(screen.getByLabelText("Choisir un document"), {
      target: { files: [new File(["x"], name)] },
    });

  it("says why a file is refused", async () => {
    const post = vi.spyOn(apiClient, "post").mockRejectedValue(
      new AxiosError("", "", undefined, undefined, {
        status: 415,
        data: { error: "typeNotAllowed" },
      } as AxiosResponse),
    );
    renderSection(DescriptionSection);
    pick("virus.exe");
    expect(await screen.findByRole("alert")).toHaveTextContent("n'est pas autorisé");
    expect(post).not.toHaveBeenCalled();
    pick("topo.pdf");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("« topo.pdf »"));
    expect(post).toHaveBeenCalledOnce();
  });

  it("lists, inserts and deletes", async () => {
    const doc = {
      name: "plan.pdf",
      url: "/u/plan.pdf",
      thumbnail_url: null,
      delete_url: "/del/1",
      activity_name: null,
    };
    const get = vi.spyOn(apiClient, "get").mockImplementation(() => answer([doc]));
    const post = vi.spyOn(apiClient, "post").mockImplementation(() => answer("OK"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const draft = renderSection(DescriptionSection);
    fireEvent.click(await screen.findByRole("button", { name: "Insérer plan.pdf" }));
    expect(draft.current.description).toContain("[plan.pdf](http://localhost");
    get.mockImplementation(() => answer([]));
    click("Supprimer plan.pdf");
    expect(await screen.findByText("plan.pdf : supprimé.")).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/del/1");
  });

  it("offers the documents of the activities", async () => {
    const file = { thumbnail_url: "/thumb.jpg", delete_url: null };
    const get = vi.spyOn(apiClient, "get").mockImplementation(() =>
      answer([
        { ...file, url: "/u/club.jpg", name: "club.jpg", activity_name: "Ski" },
        { ...file, url: "/u/own.jpg", name: "own.jpg", activity_name: null },
      ]),
    );
    const props = { ...PROPS, urls: { ...PROPS.urls, activityDocuments: "/documents" } };
    const draft = renderSection(DescriptionSection, {}, props);
    click("Documents de l'activité");
    const inserts = await screen.findAllByRole("button", {
      name: "Insérer club.jpg",
      hidden: true,
    });
    fireEvent.click(inserts[inserts.length - 1]);
    expect(draft.current.description).toContain("![club.jpg](http://localhost");
    expect(draft.current.description).toContain("/thumb.jpg)");
    expect(String(get.mock.calls.at(-1)?.[1]?.params)).toBe("activity_ids=3");
  });
});

describe("shown prices", () => {
  it("always have two decimals, typed or saved", () => {
    expect(["12", "12.5", "12.50", "0.01", ""].map(priceText)).toEqual([
      "12,00",
      "12,50",
      "12,50",
      "0,01",
      "",
    ]);
  });
});

describe("badges needing a level", () => {
  const badge = (patch: Partial<EditorOptions["badges"][number]>) => ({
    ...OPTIONS,
    badges: [{ ...OPTIONS.badges[0], ...patch }],
  });
  const condition = (level: number | null): Condition => ({
    kind: "badge",
    invert: false,
    badgeId: 4,
    activityId: 3,
    level,
  });
  const messages = (options: EditorOptions, level: number | null) => {
    const restrictions = [condition(level)];
    const items = [{ id: null, title: "Frais", prices: [price({ restrictions })] }];
    return contentErrors({ ...DRAFT, restrictions, items }, options);
  };

  it("asks for the level of registration and price conditions", () => {
    expect(messages(OPTIONS, null)).toEqual([
      { section: "restrictions", message: "Précisez le niveau du badge « Niveau »." },
      { section: "prices", message: "Tarif réservé : Précisez le niveau du badge « Niveau »." },
    ]);
    expect(messages(OPTIONS, 7)).toEqual([]);
    expect(messages(badge({ requiresLevel: false }), null)).toEqual([]);
  });

  it("asks for another badge or activity when there is no level to choose", () => {
    expect(messages(badge({ hasLevel: false, levels: {} }), null)[0].message).toBe(
      "Le badge « Niveau » n'a aucun niveau : choisissez un autre badge.",
    );
    expect(messages(badge({ levels: {} }), null)[0].message).toBe(
      "Le badge « Niveau » n'a aucun niveau pour cette activité : choisissez une autre activité ou un autre badge.",
    );
  });
});
