"""Helpers to use the event editor in tests."""

import json
from datetime import datetime, timedelta
from io import BytesIO

from bs4 import BeautifulSoup


def read_props(response) -> dict:
    """:return: the properties of the event editor of a page."""
    soup = BeautifulSoup(response.text, features="lxml")
    island = soup.find(attrs={"data-react-island": "EventEditor"})
    return json.loads(island.find("script", attrs={"data-island-props": True}).string)


def editor_draft(client, url: str) -> dict:
    """:return: what the editor of a page would send back without any change."""
    response = client.get(url)
    assert response.status_code == 200, response.text
    props = read_props(response)
    source = props["source"]
    return props["draft"] | {
        "editSessionId": props["editSessionId"],
        "duplicateEventId": source["id"] if source else None,
    }


def save(client, url: str, draft: dict, photo: tuple[bytes, str] | None = None):
    """Saves a draft.

    :param client: Test client of the saving user.
    :param url: Url of the add or edit page.
    :param draft: Draft to save.
    :param photo: Content and name of the uploaded photo, if any.
    :return: The response.
    """
    data = {"draft": json.dumps(draft)}
    if photo:
        data["photo"] = (BytesIO(photo[0]), photo[1])
    return client.post(url, data=data, content_type="multipart/form-data")


def in_days(days: int, hour: int = 8) -> str:
    """:return: a local time of the editor, ``days`` days from now."""
    date = datetime.now() + timedelta(days=days)
    return date.replace(hour=hour, minute=0).isoformat(timespec="minutes")


def new_draft(client, **changes) -> dict:
    """:return: the draft of a new event with the mandatory fields filled."""
    draft = editor_draft(client, "/collectives/add")
    return draft | {
        "title": "Test collectives",
        "start": in_days(10),
        "end": in_days(10, 17),
        **changes,
    }


def price(**changes) -> dict:
    """:return: a new price of a draft."""
    return {
        "id": None,
        "title": "Normal",
        "amount": "10.00",
        "startDate": None,
        "endDate": None,
        "maxUses": None,
        "enabled": True,
        "restrictions": [],
        "useCount": 0,
        **changes,
    }


def question(**changes) -> dict:
    """:return: a new question of a draft."""
    return {
        "id": None,
        "title": "Question",
        "description": "",
        "type": "Text",
        "choices": [],
        "required": False,
        "enabled": True,
        "answerCount": 0,
        **changes,
    }


def errors(response) -> set[str]:
    """:return: the sections in error of a refused save."""
    assert response.status_code == 422, response.text
    return {error["section"] for error in response.json["errors"]}
