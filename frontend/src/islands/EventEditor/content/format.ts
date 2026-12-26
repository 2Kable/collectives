/** Markdown formatting applied to the selection of a text. */

export type Format =
  | "bold"
  | "italic"
  | "strike"
  | "heading"
  | "list"
  | "orderedList"
  | "table"
  | "link"
  | "image";

export interface Selection {
  value: string;
  start: number;
  end: number;
}

const WRAPPERS = { bold: "**", italic: "_", strike: "~~" };
const LINE_PREFIXES = { heading: "### ", list: "- ", orderedList: "1. " };
const TABLE = "| Colonne 1 | Colonne 2 |\n|---|---|\n| Texte | Texte |";

function replace(
  value: string,
  start: number,
  end: number,
  [before, inner, after]: [string, string, string],
): Selection {
  const from = start + before.length;
  return {
    value: value.slice(0, start) + before + inner + after + value.slice(end),
    start: from,
    end: from + inner.length,
  };
}

/** Puts `text` on lines of its own at the selection. */
function block(value: string, start: number, end: number, text: string): Selection {
  const before = start === 0 || value.slice(0, start).endsWith("\n\n") ? "" : "\n\n";
  const after = value.slice(end).startsWith("\n\n") ? "" : "\n\n";
  return replace(value, start, end, [before, text, after]);
}

export function format({ value, start, end }: Selection, kind: Format): Selection {
  const selected = value.slice(start, end);
  switch (kind) {
    case "bold":
    case "italic":
    case "strike": {
      const mark = WRAPPERS[kind];
      return replace(value, start, end, [mark, selected || "texte", mark]);
    }
    case "link":
    case "image": {
      const before = kind === "image" ? "![" : "[";
      return replace(value, start, end, [before, selected || "texte", "](https://)"]);
    }
    case "table":
      return block(value, end, end, TABLE);
    default: {
      // Prefixes every line touched by the selection
      const from = value.lastIndexOf("\n", start - 1) + 1;
      const prefix = LINE_PREFIXES[kind];
      const lines = value
        .slice(start === 0 ? 0 : from, end)
        .split("\n")
        .map((line) => prefix + line)
        .join("\n");
      return replace(value, start === 0 ? 0 : from, end, ["", lines, ""]);
    }
  }
}
