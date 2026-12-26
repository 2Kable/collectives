/** Documents attached to the event: list, upload and deletion. */
import { apiClient } from "@/api/client";
import type { EventEditorProps, UploadedDocument } from "@/types/eventEditor";
import { isAxiosError } from "axios";
import { useCallback, useEffect, useState } from "react";

/** A file as listed by the upload API. */
export interface ApiFile {
  name: string;
  url: string;
  thumbnail_url: string | null;
  delete_url: string | null;
  /** Set for a document of an activity. */
  activity_name: string | null;
}

export function toDocument(file: ApiFile): UploadedDocument {
  return {
    name: file.name,
    url: file.url,
    isImage: Boolean(file.thumbnail_url),
    deleteUrl: file.delete_url ?? "",
  };
}

/** Documents of the activities: the API lists them along with those of the event. */
export async function activityDocuments(
  url: string,
  activityIds: number[],
): Promise<(UploadedDocument & { insertUrl: string })[]> {
  const params = new URLSearchParams(activityIds.map((id) => ["activity_ids", String(id)]));
  const { data } = await apiClient.get<ApiFile[]>(url, { params });
  return data.filter((file) => file.activity_name).map(toListed);
}

/** Images are inserted by their thumbnail, as the former editor did. */
function toListed(file: ApiFile): UploadedDocument & { insertUrl: string } {
  return { ...toDocument(file), insertUrl: file.thumbnail_url ?? file.url };
}

export type ListedDocument = ReturnType<typeof toListed>;

export function uploadError(code: unknown, name: string): string {
  if (code === "typeNotAllowed") {
    return `« ${name} » : ce type de document n'est pas autorisé.`;
  }
  if (code === "fileTooLarge") {
    return `« ${name} » est trop volumineux, ou le nombre maximum de documents est atteint.`;
  }
  return `Le téléversement de « ${name} » a échoué.`;
}

/** Why a file would be refused, or "" to send it. */
export function refusal(file: File, count: number, options: EventEditorProps["options"]): string {
  if (count >= options.maxDocuments) {
    return `« ${file.name} » : ${options.maxDocuments} documents au maximum.`;
  }
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!options.documentExtensions.includes(extension)) {
    return uploadError("typeNotAllowed", file.name);
  }
  if (file.size > options.maxDocumentBytes) {
    return `« ${file.name} » est trop volumineux.`;
  }
  return "";
}

export function useDocuments({ urls, options }: EventEditorProps) {
  const [documents, setDocuments] = useState<ListedDocument[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await apiClient.get<ApiFile[]>(urls.documents);
      const list = data.map(toListed);
      setDocuments(list);
      return list;
    } catch {
      setError("La liste des documents n'a pas pu être chargée.");
      return null;
    }
  }, [urls.documents]);

  useEffect(() => {
    load();
  }, [load]);

  /** Sends the files one by one and returns those added. */
  const upload = async (files: File[]): Promise<ListedDocument[]> => {
    const errors: string[] = [];
    const known = new Set(documents.map((doc) => doc.url));
    let list = documents;
    setError("");
    for (const file of files) {
      const refused = refusal(file, list.length, options);
      if (refused) {
        errors.push(refused);
        continue;
      }
      setStatus(`Téléversement de « ${file.name} » en cours…`);
      const body = new FormData();
      body.append("image", file);
      try {
        await apiClient.post(urls.upload, body);
        list = (await load()) ?? list;
      } catch (failure) {
        const response = isAxiosError(failure) ? failure.response : undefined;
        const code = response?.data?.error ?? (response?.status === 413 && "fileTooLarge");
        errors.push(uploadError(code, file.name));
      }
    }
    const added = list.filter((doc) => !known.has(doc.url));
    setStatus(added.length ? `${added.map((doc) => doc.name).join(", ")} : ajouté.` : "");
    setError(errors.join(" "));
    return added;
  };

  const remove = async (doc: UploadedDocument) => {
    setError("");
    try {
      await apiClient.post(doc.deleteUrl);
      setStatus(`${doc.name} : supprimé.`);
      await load();
    } catch {
      setError(`« ${doc.name} » n'a pas pu être supprimé.`);
    }
  };

  return { documents, status, error, upload, remove };
}

export function markdownLink(doc: ListedDocument): string {
  const url = new URL(doc.insertUrl, document.baseURI).href;
  return `${doc.isImage ? "!" : ""}[${doc.name}](${url})`;
}
