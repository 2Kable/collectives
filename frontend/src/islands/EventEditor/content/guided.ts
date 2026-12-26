/**
 * The club's description template: text with a `{key}` for each guided field.
 * Same rules as `collectives/utils/guided_description.py`: a line whose field is
 * empty is left out, and a text is only read back into the fields when writing
 * it from them loses nothing.
 */
import type { GuidedField } from "@/types/eventEditor";

const PLACEHOLDER = /\{(\w+)\}/;
const LONE_PLACEHOLDER = /^\s*\{(\w+)\}\s*$/;

/** Removes the differences that have no effect once rendered. */
function normalize(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
}

export function generateDescription(template: string, values: Record<string, string>): string {
  const lines = template.split("\n").flatMap((line) => {
    const match = PLACEHOLDER.exec(line);
    if (!match) {
      return [line];
    }
    const value = (values[match[1]] ?? "").trimEnd();
    if (!value) {
      return [];
    }
    return [line.slice(0, match.index) + value + line.slice(match.index + match[0].length)];
  });
  return normalize(lines.join("\n"));
}

/** A template line that starts a part of a description: a labelled field or a fixed text. */
interface Anchor {
  key: string | null;
  prefix: string;
  suffix: string;
}

function anchors(template: string): Anchor[] {
  return template.split("\n").flatMap<Anchor>((line) => {
    const match = PLACEHOLDER.exec(line);
    if (LONE_PLACEHOLDER.test(line) || (!match && !line.trim())) {
      return [];
    }
    if (!match) {
      return [{ key: null, prefix: line, suffix: "" }];
    }
    return [
      {
        key: match[1],
        prefix: line.slice(0, match.index).trimEnd(),
        suffix: line.slice(match.index + match[0].length),
      },
    ];
  });
}

/** The value of the field on this line, or null if the line is not this anchor. */
function read({ key, prefix, suffix }: Anchor, line: string): string | null {
  if (key === null) {
    return line === prefix ? "" : null;
  }
  const rest = line.slice(prefix.length).trim();
  if (!line.startsWith(prefix) || !rest.endsWith(suffix)) {
    return null;
  }
  return rest.slice(0, rest.length - suffix.length);
}

/** Values of the guided fields found in a description, or null when some text would be lost. */
export function parseDescription(
  template: string,
  fields: GuidedField[],
  description: string,
): Record<string, string> | null {
  if (fields.length === 0) {
    return null;
  }
  const marks = anchors(template);
  const multiline = new Set(fields.filter((field) => field.multiline).map((field) => field.key));
  // A field alone on its line holds the text found before any label
  const freeKeys = template.split("\n").flatMap((line) => LONE_PLACEHOLDER.exec(line)?.[1] ?? []);
  const parts: Record<string, string[]> = Object.fromEntries(freeKeys.map((key) => [key, []]));
  const kept: string[] = [];
  let current: string | null = freeKeys[0] ?? null;
  let next = 0;

  for (const line of normalize(description).split("\n")) {
    const found = marks.findIndex((mark, i) => i >= next && read(mark, line) !== null);
    if (found < 0) {
      if (current === null && line) {
        return null;
      }
      if (current !== null) {
        parts[current].push(line);
      }
      kept.push(line);
      continue;
    }
    const { key } = marks[found];
    const value = read(marks[found], line) as string;
    next = found + 1;
    current = null;
    if (key === null) {
      kept.push(line);
      continue;
    }
    parts[key] = [value];
    const continues = multiline.has(key);
    if (continues) {
      current = key;
    }
    if (value || continues) {
      kept.push(line);
    }
  }

  const values = Object.fromEntries(
    Object.entries(parts).map(([key, lines]) => [key, lines.join("\n").trimEnd()]),
  );
  for (const key of freeKeys) {
    values[key] = values[key].replace(/^\n+/, "");
  }
  // A label followed by nothing is an empty field
  const emptyLabels = new Set(
    marks.filter((mark) => mark.key && !values[mark.key]).map((mark) => mark.prefix),
  );
  const expected = kept.filter((line) => !emptyLabels.has(line)).join("\n");
  if (generateDescription(template, values) !== normalize(expected)) {
    return null;
  }
  return Object.fromEntries(fields.map((field) => [field.key, values[field.key] ?? ""]));
}
