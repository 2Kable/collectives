"""Tests of the guided fields derived from the description template."""

from collections import defaultdict

import pytest

from collectives.utils.guided_description import compose, parse, parse_template

TEMPLATE = """{observations}

Secteur\u202f: {secteur}
Altitude max.\u202f: {altitude}m

Matériel requis\u202f:
"""

FIELDS, COMPOSABLE = parse_template(TEMPLATE)


def test_fields():
    """Fields are read from the template."""
    assert [(f.key, f.label, f.suffix, f.multiline) for f in FIELDS] == [
        ("observations", "Présentation", "", True),
        ("secteur", "Secteur", "", False),
        ("altitude", "Altitude max.", "m", False),
        ("field_5", "Matériel requis", "", True),
    ]
    assert COMPOSABLE.endswith("Matériel requis\u202f: {field_5}")


def test_unusable_template():
    """A line with several fields cannot be read back."""
    assert parse_template("De {depart} à {arrivee}")[0] == []
    assert parse("text", [], "De {depart} à {arrivee}") is None


@pytest.mark.parametrize(
    "description",
    [
        "",
        "Une sortie.",
        "Une sortie.\n\nAvec deux paragraphes.\n\nSecteur\u202f: Aravis",
        "Secteur\u202f: Aravis\nAltitude max.\u202f: 2500m",
        "Matériel requis\u202f:\n- corde\n- casque",
        "Intro\n\nSecteur\u202f: Aravis\n\nMatériel requis\u202f: corde",
    ],
)
def test_round_trip(description):
    """Composing the parsed values gives back the description."""
    values = parse(description, FIELDS, COMPOSABLE)
    assert compose(COMPOSABLE, values) == description


def test_empty_lines_of_the_default_description():
    """Lines of empty fields, as in the default description, hold nothing."""
    blank = TEMPLATE.format_map(defaultdict(str))
    assert set(parse(blank, FIELDS, COMPOSABLE).values()) == {""}


def test_ordinary_space_before_colon():
    """The kind of space before a colon does not matter."""
    values = parse("Secteur : Aravis", FIELDS, COMPOSABLE)
    assert values["secteur"] == "Aravis"


@pytest.mark.parametrize(
    "description",
    [
        "Secteur\u202f: Aravis\nTexte hors champ",
        "Altitude max.\u202f: 2500m\nSecteur\u202f: Aravis",
        "Secteur\u202f: Aravis\nSecteur\u202f: Bauges",
    ],
)
def test_text_which_would_be_lost(description):
    """A text that cannot be placed in a field cannot be edited with fields."""
    values = parse(description, FIELDS, COMPOSABLE)
    assert values is None or compose(COMPOSABLE, values) == description
