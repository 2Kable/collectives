"""Guided fields of an event description, derived from the club's template.

Each club edits ``Configuration.DESCRIPTION_TEMPLATE``, so the fields are read
from it rather than hardcoded:

- a line ``Label : {key}suffix`` is a single-line field;
- a line ``Label :`` without placeholder is a multiline field with a generated key;
- a line holding only a ``{key}`` is a multiline field.

Any other line is a fixed text. A description is composed by replacing each
``{key}`` of the template by its value and dropping the lines whose field is
empty. The editor must compose the text the same way.
"""

import re
from dataclasses import dataclass

PLACEHOLDER = re.compile(r"\{(\w+)\}")
SPACE_BEFORE_COLON = re.compile(r"[ \u00a0\u202f]+:")
LABEL_LINE = re.compile(r"^(?P<label>[^{}]*\S)\s*:\s*$")
FIELD_LINE = re.compile(r"^(?P<label>[^{}]*\S)\s*:\s*\{(?P<key>\w+)\}(?P<suffix>.*)$")

OBSERVATIONS_KEY = "observations"
OBSERVATIONS_LABEL = "Présentation"


@dataclass
class GuidedField:
    """A field of the guided description."""

    key: str
    label: str
    suffix: str
    multiline: bool


def parse_template(template: str) -> tuple[list[GuidedField], str]:
    """Reads the guided fields of a description template.

    :param template: Description template of the club.
    :return: The fields, and the template with a ``{key}`` for each of them. No
        field means the description can only be edited as free text.
    """
    fields = []
    lines = []
    source_lines = template.replace("\r\n", "\n").strip().split("\n")
    for index, line in enumerate(map(str.rstrip, source_lines)):
        if match := PLACEHOLDER.fullmatch(line.strip()):
            key = match[1]
            label = OBSERVATIONS_LABEL if key == OBSERVATIONS_KEY else key
            fields.append(GuidedField(key, label, "", True))
        elif match := FIELD_LINE.match(line):
            fields.append(
                GuidedField(match["key"], match["label"], match["suffix"], False)
            )
        elif match := LABEL_LINE.match(line):
            key = f"field_{index}"
            fields.append(GuidedField(key, match["label"], "", True))
            lines.append(f"{line} {{{key}}}")
            continue
        lines.append(line)

    # A line with several placeholders, or a repeated key, cannot be parsed back
    keys = [key for line in lines for key in PLACEHOLDER.findall(line)]
    if sorted(keys) != sorted({field.key for field in fields}):
        return [], template
    return fields, "\n".join(lines)


def compose(template: str, values: dict[str, str]) -> str:
    """Builds a description from the guided values.

    :param template: Template returned by :py:func:`parse_template`.
    :param values: Value of each field. A value starting with a line break starts
        below its label.
    :return: The Markdown description.
    """
    lines = []
    for line in template.split("\n"):
        match = PLACEHOLDER.search(line)
        if match is None:
            lines.append(line)
            continue
        value = values.get(match[1], "").rstrip()
        if not value:
            continue
        lines.append(line[: match.start()] + value + line[match.end() :])
    return normalize("\n".join(lines))


def normalize(text: str) -> str:
    """Removes the differences of a description that have no effect once rendered.

    :param text: Markdown description.
    :return: The text without trailing spaces nor repeated blank lines.
    """
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip("\n")


def _comparable(text: str) -> str:
    """Normalizes a text, ignoring which kind of space precedes a colon."""
    return SPACE_BEFORE_COLON.sub(" :", normalize(text))


def _line_pattern(line: str) -> re.Pattern:
    """Builds the pattern matching a template line holding a field."""
    match = PLACEHOLDER.search(line)
    prefix = line[: match.start()].rstrip()
    suffix = line[match.end() :]
    return re.compile(
        f"^{re.escape(_comparable(prefix))}\\s*(?P<value>.*?){re.escape(suffix)}\\s*$"
    )


def _anchors(fields: list[GuidedField], template: str) -> list[tuple]:
    """Lists the template lines that start a part of a description: labelled
    fields and fixed texts, as ``(field, pattern)``."""
    by_key = {field.key: field for field in fields}
    anchors = []
    for line in template.split("\n"):
        if PLACEHOLDER.fullmatch(line.strip()):
            continue
        if match := PLACEHOLDER.search(line):
            anchors.append((by_key[match[1]], _line_pattern(line)))
        elif line.strip():
            anchors.append((None, re.compile(f"^{re.escape(_comparable(line))}$")))
    return anchors


def parse(
    description: str, fields: list[GuidedField], template: str
) -> dict[str, str] | None:
    """Splits a description into the values of the guided fields.

    Lines of empty fields may be missing or present.

    :param description: Markdown description.
    :param fields: Fields returned by :py:func:`parse_template`.
    :param template: Template returned by :py:func:`parse_template`.
    :return: The values by key, or None if the description cannot be composed back
        from them without loss.
    """
    if not fields:
        return None

    anchors = _anchors(fields, template)
    # A field alone on its line holds the text found before any label
    free_keys = [
        match[1]
        for line in template.split("\n")
        if (match := PLACEHOLDER.fullmatch(line.strip()))
    ]
    current = free_keys[0] if free_keys else None
    parts = {key: [] for key in free_keys}
    kept = []
    next_anchor = 0
    original = normalize(description).split("\n")
    for line, comparable in zip(original, _comparable(description).split("\n")):
        for position, (field, pattern) in enumerate(anchors[next_anchor:], next_anchor):
            match = pattern.match(comparable)
            if match is None:
                continue
            next_anchor = position + 1
            current = None
            if field is None:
                kept.append(line)
                break
            parts[field.key] = [match["value"]]
            if field.multiline:
                current = field.key
            if match["value"] or field.multiline:
                kept.append(line)
            break
        else:
            if current is None and line:
                return None
            if current is not None:
                parts[current].append(line)
            kept.append(line)

    values = {key: "\n".join(part).rstrip() for key, part in parts.items()}
    for key in free_keys:
        values[key] = values[key].lstrip("\n")
    # A label followed by nothing is an empty field
    empty_labels = {
        _comparable(line[: match.start()])
        for line in template.split("\n")
        if (match := PLACEHOLDER.search(line))
        and match.start()
        and not values.get(match[1])
    }
    expected = "\n".join(line for line in kept if _comparable(line) not in empty_labels)

    if _comparable(compose(template, values)) != _comparable(expected):
        return None
    return {field.key: values.get(field.key, "") for field in fields}
