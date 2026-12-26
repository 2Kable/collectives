import { apiClient } from "@/api/client";
import type { EventDraft, Leader, SectionKey } from "@/types/eventEditor";
import { isAxiosError } from "axios";

export interface SaveError {
  section: SectionKey;
  message: string;
}

export type SaveResult =
  | { kind: "saved"; url: string }
  | { kind: "refused"; errors: SaveError[] }
  | { kind: "failed"; message: string };

export interface SaveRequest {
  url: string;
  draft: EventDraft;
  photo: File | null;
  editSessionId: string;
  duplicateEventId: number | null;
}

export function savePayload({ draft, photo, editSessionId, duplicateEventId }: SaveRequest) {
  const payload = new FormData();
  payload.append("draft", JSON.stringify({ ...draft, editSessionId, duplicateEventId }));
  if (photo) {
    payload.append("photo", photo);
  }
  return payload;
}

export async function saveEvent(request: SaveRequest): Promise<SaveResult> {
  try {
    const response = await apiClient.post<{ url: string }>(request.url, savePayload(request));
    return { kind: "saved", url: response.data.url };
  } catch (error) {
    const response = isAxiosError(error) ? error.response : undefined;
    if (response?.status === 422 && response.data?.errors?.length) {
      return { kind: "refused", errors: response.data.errors };
    }
    if (response?.status === 403) {
      return { kind: "failed", message: "Vous n'avez pas le droit d'enregistrer cette sortie." };
    }
    if (response?.status === 413) {
      return {
        kind: "failed",
        message: "L'envoi est trop volumineux : choisissez une photo plus légère, puis réessayez.",
      };
    }
    return {
      kind: "failed",
      message: "L'enregistrement a échoué. Vos saisies sont conservées : réessayez.",
    };
  }
}

export interface LeaderSearch {
  query: string;
  eventTypeId: number;
  /** Activities one of which the leaders must lead; empty for any. */
  activityIds: number[];
  excludedIds: number[];
}

/** Under this length the server searches nothing. */
export const MIN_LEADER_QUERY = 2;

export async function searchEditorLeaders(url: string, search: LeaderSearch): Promise<Leader[]> {
  const params = new URLSearchParams({ q: search.query, etype: String(search.eventTypeId) });
  for (const id of search.activityIds) {
    params.append("aid", String(id));
  }
  for (const id of search.excludedIds) {
    params.append("eid", String(id));
  }
  const response = await apiClient.get<Leader[]>(url, { params });
  return response.data;
}
