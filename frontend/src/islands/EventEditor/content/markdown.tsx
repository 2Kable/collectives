/**
 * Preview of a description. The text becomes React elements, never HTML: tags
 * typed in it stay text, as the server drops them (cmark-gfm in safe mode).
 */
import type { ReactNode } from "react";

const INLINE =
  /(`[^`]+`)|!\[([^\]]*)\]\(([^)\s]*)\)|\[([^\]]+)\]\(([^)\s]*)\)|(https?:\/\/[^\s<]+[^\s<.,;:!?)])|\*\*(.+?)\*\*|(?<!\w)__(.+?)__(?!\w)|~~(.+?)~~|\*(.+?)\*|(?<!\w)_(.+?)_(?!\w)/;

export function isSafeUrl(url: string): boolean {
  const scheme = /^\s*([a-z][a-z0-9+.-]*):/i.exec(url);
  return !scheme || ["http", "https", "mailto"].includes(scheme[1].toLowerCase());
}

function link(url: string, content: ReactNode, key: number): ReactNode {
  if (!isSafeUrl(url)) {
    return content;
  }
  return (
    <a key={key} href={url} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let rest = text;
  let key = 0;
  for (let match = INLINE.exec(rest); match; match = INLINE.exec(rest)) {
    const [whole, code, alt, src, label, href, bare, bold, bold2, strike, italic, italic2] = match;
    nodes.push(rest.slice(0, match.index));
    key += 1;
    if (code) {
      nodes.push(<code key={key}>{code.slice(1, -1)}</code>);
    } else if (src !== undefined) {
      nodes.push(isSafeUrl(src) ? <img key={key} src={src} alt={alt} /> : alt);
    } else if (href !== undefined) {
      nodes.push(link(href, inline(label), key));
    } else if (bare) {
      nodes.push(link(bare, bare, key));
    } else if (bold || bold2) {
      nodes.push(<strong key={key}>{inline(bold || bold2)}</strong>);
    } else if (strike) {
      nodes.push(<del key={key}>{inline(strike)}</del>);
    } else {
      nodes.push(<em key={key}>{inline(italic || italic2)}</em>);
    }
    rest = rest.slice(match.index + whole.length);
  }
  nodes.push(rest);
  return nodes;
}

/** Single line breaks are kept, like on the server. */
function lines(rows: string[]): ReactNode[] {
  return rows.flatMap((row, i) => {
    // biome-ignore lint/suspicious/noArrayIndexKey: the preview is rebuilt as a whole
    const content = <span key={i}>{inline(row)}</span>;
    // biome-ignore lint/suspicious/noArrayIndexKey: same
    return i === 0 ? [content] : [<br key={`br${i}`} />, content];
  });
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

function cells(row: string): string[] {
  return row
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());
}

function startsBlock(row: string, next: string | undefined): boolean {
  return (
    HEADING.test(row) ||
    ITEM.test(row) ||
    RULE.test(row) ||
    row.startsWith(">") ||
    row.startsWith("```") ||
    (row.includes("|") && next !== undefined && next.includes("-") && TABLE_RULE.test(next))
  );
}

function row(tag: "td" | "th", text: string, key: number): ReactNode {
  const Cell = tag;
  return (
    <tr key={key}>
      {cells(text).map((cell, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the preview is rebuilt as a whole
        <Cell key={i}>{inline(cell)}</Cell>
      ))}
    </tr>
  );
}

export function renderMarkdown(text: string): ReactNode[] {
  const rows = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  const take = (test: (row: string) => boolean): string[] => {
    const taken: string[] = [];
    while (i < rows.length && test(rows[i])) {
      taken.push(rows[i]);
      i += 1;
    }
    return taken;
  };

  while (i < rows.length) {
    const current = rows[i];
    const key = i;
    const heading = HEADING.exec(current);
    if (!current.trim()) {
      i += 1;
    } else if (current.startsWith("```")) {
      i += 1;
      const code = take((r) => !r.startsWith("```"));
      i += 1;
      blocks.push(<pre key={key}>{code.join("\n")}</pre>);
    } else if (heading) {
      const Title = `h${heading[1].length}` as "h1";
      blocks.push(<Title key={key}>{inline(heading[2])}</Title>);
      i += 1;
    } else if (RULE.test(current)) {
      blocks.push(<hr key={key} />);
      i += 1;
    } else if (current.startsWith(">")) {
      const quoted = take((r) => r.startsWith(">")).map((r) => r.replace(/^>\s?/, ""));
      blocks.push(<blockquote key={key}>{renderMarkdown(quoted.join("\n"))}</blockquote>);
    } else if (ITEM.test(current)) {
      const List = /^\s*\d/.test(current) ? "ol" : "ul";
      const items = take((r) => ITEM.test(r));
      blocks.push(
        <List key={key}>
          {items.map((item, n) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the preview is rebuilt as a whole
            <li key={n}>{inline((ITEM.exec(item) as RegExpExecArray)[2])}</li>
          ))}
        </List>,
      );
    } else if (current.includes("|") && startsBlock(current, rows[i + 1])) {
      i += 2;
      const body = take((r) => r.includes("|"));
      blocks.push(
        <table key={key}>
          <thead>{row("th", current, 0)}</thead>
          <tbody>{body.map((r, n) => row("td", r, n))}</tbody>
        </table>,
      );
    } else {
      i += 1;
      const rest = take((r) => r.trim() !== "" && !startsBlock(r, rows[i + 1]));
      blocks.push(<p key={key}>{lines([current, ...rest])}</p>);
    }
  }
  return blocks;
}
