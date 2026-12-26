import { savePayload } from "@/api/eventEditor";
import { describe, expect, it } from "vitest";
import { CLIMBING, COLLECTIVE, EVENING, SKI, draft, leader, props } from "./fixtures";
import { allowedActivities, allowedTypes, shellErrors } from "./rules";
import { changedSections, editorReducer, initialState } from "./state";

const ids = (list: { id: number }[]) => list.map((item) => item.id);
const { options } = props();

describe("allowed activities", () => {
  const leaders = [leader(1, [SKI, CLIMBING]), leader(2, [SKI], "Marc D.")];

  it("needs every leader with one activity", () => {
    expect(ids(allowedActivities(draft({ leaders }), options))).toEqual([SKI]);
  });

  it("needs one leader with several activities", () => {
    const several = draft({ leaders, multiActivities: true });
    expect(ids(allowedActivities(several, options))).toEqual([SKI, CLIMBING]);
    const evening = draft({ leaders, eventTypeId: EVENING });
    expect(ids(allowedActivities(evening, options))).toEqual([SKI, CLIMBING]);
  });

  it("gives everything to a moderator", () => {
    const moderator = { ...options, isModerator: true };
    const nobody = draft({ leaders: [leader(1, [])] });
    expect(ids(allowedActivities(nobody, moderator))).toEqual([SKI, CLIMBING]);
  });

  it("keeps types without activity for someone who leads nothing", () => {
    const nobody = draft({ leaders: [leader(1, [])] });
    expect(ids(allowedTypes(nobody, options, EVENING))).toEqual([EVENING]);
    expect(ids(allowedTypes(nobody, options, COLLECTIVE))).toEqual([COLLECTIVE, EVENING]);
  });
});

describe("leaders of a saved event", () => {
  // Marc no longer leads the activity of the event
  const marc = leader(2, [CLIMBING], "Marc D.");
  const saved = draft({ leaders: [leader(1, [SKI, CLIMBING]), marc] });
  const errors = (patch: Parameters<typeof draft>[0]) =>
    shellErrors({ ...saved, ...patch }, options, saved).map((error) => error.section);

  it("accepts them unchanged, whatever else changes", () => {
    expect(errors({ title: "Autre", mainLeaderId: 2, leaders: [marc, saved.leaders[0]] })).toEqual(
      [],
    );
  });

  it("checks them once they or the activities are added to", () => {
    expect(errors({ leaders: [marc] })).toEqual(["leaders"]);
    expect(errors({ leaders: [...saved.leaders, leader(3, [SKI])] })).toEqual(["leaders"]);
    expect(errors({ multiActivities: true, activityIds: [SKI, CLIMBING] })).toEqual([]);
    const nobody = { ...saved, leaders: [marc] };
    expect(
      shellErrors({ ...nobody, activityIds: [CLIMBING, SKI] }, options, {
        ...nobody,
        activityIds: [CLIMBING],
      }).map((error) => error.section),
    ).toEqual(["leaders"]);
  });

  it("keeps the saved activities allowed, and always checks a new event", () => {
    expect(ids(allowedActivities(saved, options, saved))).toEqual([SKI, CLIMBING]);
    expect(ids(allowedActivities(saved, options))).toEqual([CLIMBING]);
    const only = draft({ leaders: [marc] });
    expect(ids(allowedActivities(only, options, only))).toEqual([SKI, CLIMBING]);
    expect(ids(allowedActivities(only, options))).toEqual([CLIMBING]);
    expect(shellErrors(saved, options).map((error) => error.section)).toEqual(["leaders"]);
  });
});

describe("start date", () => {
  const empty = draft({ start: null, end: null, registrationOpen: null, registrationClose: null });

  it("sets the end and the registration dates", () => {
    const state = initialState(props({ mode: "new", draft: empty }));
    const next = editorReducer(state, { type: "start", start: "2027-03-01T08:00" });
    expect(next.draft).toMatchObject({
      end: "2027-03-01T17:00",
      registrationOpen: "2027-02-22T07:00",
      registrationClose: "2027-02-28T18:00",
    });
    expect(changedSections(next)).toEqual(["dates"]);
  });

  it("keeps the duration and the registration dates chosen by the user", () => {
    const two = draft({ end: "2027-01-17T16:00" });
    let state = initialState(props({ mode: "new", draft: two }));
    state = editorReducer(state, {
      type: "registration",
      patch: { registrationOpen: "2027-01-01T07:00" },
    });
    state = editorReducer(state, { type: "start", start: null });
    state = editorReducer(state, { type: "start", start: "2027-02-06T08:00" });
    expect(state.draft.end).toBe("2027-02-07T16:00");
    expect(state.draft.registrationOpen).toBe("2027-01-01T07:00");
  });

  it("does not move the registration of a saved event", () => {
    const next = editorReducer(initialState(props()), {
      type: "start",
      start: "2027-02-06T08:00",
    });
    expect(next.draft.registrationClose).toBe("2027-01-15T18:00");
  });

  it("shifts price dates when duplicating, without counting it as a change", () => {
    const price = {
      id: null,
      title: "Adulte",
      amount: "10",
      startDate: "2026-01-01",
      endDate: null,
      maxUses: null,
      enabled: true,
      restrictions: [],
      useCount: 0,
    };
    const source = draft({
      start: null,
      end: null,
      items: [{ id: null, title: "Frais", prices: [price] }],
    });
    const state = initialState(
      props({
        mode: "duplicate",
        draft: source,
        source: { id: 3, title: "Avant", start: "2026-01-17T08:00", end: "2026-01-17T17:00" },
      }),
    );
    const once = editorReducer(state, { type: "start", start: "2026-01-24T08:00" });
    const twice = editorReducer(once, { type: "start", start: "2026-01-31T08:00" });
    expect(twice.draft.items[0].prices[0]).toMatchObject({
      startDate: "2026-01-15",
      endDate: null,
    });
    expect(changedSections(twice)).toEqual(["dates"]);
  });
});

describe("dates of a copy", () => {
  const copy = (start: string, end: string) =>
    initialState(
      props({
        mode: "duplicate",
        draft: draft({ start: null, end: null }),
        source: { id: 3, title: "Avant", start, end },
      }),
    );
  const source = () => copy("2026-01-23T20:28", "2026-01-26T04:28");
  const pick = (state: ReturnType<typeof source>, start: string | null) =>
    editorReducer(state, { type: "start", start });
  const dates = (state: ReturnType<typeof source>) => [state.draft.start, state.draft.end];

  it("gives the length and end time of the source to the first start date", () => {
    expect(dates(pick(source(), "2026-02-06T20:28"))).toEqual([
      "2026-02-06T20:28",
      "2026-02-09T04:28",
    ]);
    const sameDay = copy("2026-01-23T09:10", "2026-01-23T12:40");
    expect(dates(pick(sameDay, "2026-02-06T09:10"))).toEqual([
      "2026-02-06T09:10",
      "2026-02-06T12:40",
    ]);
  });

  it("keeps the chosen times and length when the start date changes again", () => {
    let state = pick(source(), "2026-02-06T20:28");
    state = editorReducer(state, { type: "patch", patch: { end: "2026-02-07T11:00" } });
    state = pick(pick(state, "2026-02-13T18:00"), null);
    expect(dates(pick(state, "2026-02-20T18:00"))).toEqual([
      "2026-02-20T18:00",
      "2026-02-21T11:00",
    ]);
  });

  it("takes the source again once the dates are restored", () => {
    let state = pick(source(), "2026-02-06T10:00");
    state = editorReducer(state, { type: "patch", patch: { end: "2026-02-06T11:00" } });
    state = editorReducer(state, { type: "undo", section: "dates" });
    expect(dates(state)).toEqual([null, null]);
    expect(state.lastStart).toBeNull();
    expect(dates(pick(state, "2026-03-06T20:28"))).toEqual([
      "2026-03-06T20:28",
      "2026-03-09T04:28",
    ]);
  });

  it("does not change the dates of a new event", () => {
    const state = initialState(props({ mode: "new", draft: draft({ start: null, end: null }) }));
    expect(dates(pick(state, "2027-02-06T08:00"))).toEqual([
      "2027-02-06T08:00",
      "2027-02-06T17:00",
    ]);
  });
});

describe("checks", () => {
  const sections = (patch: Parameters<typeof draft>[0]) =>
    shellErrors(draft(patch), options).map((error) => error.section);

  it("accepts a complete event", () => {
    expect(sections({})).toEqual([]);
  });

  it("tells what is missing apart from what is wrong", () => {
    const errors = shellErrors(draft({ title: " ", activityIds: [], start: null }), options);
    expect(errors.map((error) => [error.section, error.missing])).toEqual([
      ["activity", true],
      ["title", true],
      ["dates", true],
    ]);
  });

  it("checks leaders, dates, places and registration", () => {
    expect(sections({ leaders: [leader(1, [CLIMBING])] })).toEqual(["leaders"]);
    expect(sections({ numOnlineSlots: 12 })).toEqual(["places"]);
    expect(sections({ registrationClose: "2027-01-17T18:00" })).toEqual(["registration"]);
    expect(sections({ end: "2027-01-15T17:00" })).toEqual(["dates"]);
  });
});

describe("changes", () => {
  it("lists changed sections and restores one", () => {
    let state = initialState(props());
    state = editorReducer(state, { type: "patch", patch: { title: "Autre", numSlots: 4 } });
    expect(changedSections(state)).toEqual(["title", "places"]);
    state = editorReducer(state, { type: "undo", section: "places" });
    expect(changedSections(state)).toEqual(["title"]);
    expect(state.draft.numSlots).toBe(10);
  });

  it("forgets the chosen photo when restored", () => {
    let state = initialState(props());
    const photo = new File(["x"], "a.jpg");
    state = editorReducer(state, { type: "photo", photo, remove: false });
    expect(changedSections(state)).toEqual(["photo"]);
    state = editorReducer(state, { type: "undo", section: "photo" });
    expect(state.photo).toBeNull();
  });
});

describe("save payload", () => {
  it("sends the draft as JSON with the photo beside it", () => {
    const photo = new File(["x"], "a.jpg");
    const payload = savePayload({
      url: "/save",
      draft: draft(),
      photo,
      editSessionId: "session",
      duplicateEventId: 3,
    });
    const sent = JSON.parse(payload.get("draft") as string);
    expect(sent).toEqual({ ...draft(), editSessionId: "session", duplicateEventId: 3 });
    expect((payload.get("photo") as File).name).toBe("a.jpg");
  });
});
