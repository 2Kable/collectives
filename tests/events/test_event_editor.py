"""Tests of the event editor: its pages, its API and the saving of its draft."""

from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy.event import listen, remove

from collectives.models import (
    ActivityType,
    Badge,
    BadgeIds,
    Event,
    EventStatus,
    Payment,
    Registration,
    RegistrationLevels,
    RegistrationStatus,
    UploadedFile,
    db,
)
from tests.events.editor_utils import (
    editor_draft,
    errors,
    in_days,
    new_draft,
    price,
    question,
    read_props,
    save,
)
from tests.fixtures.client import login
from tests.fixtures.user import promote_to_leader

# pylint: disable=unused-argument, too-many-positional-arguments
# pylint: disable=unused-import
from tests.mock.mail import mail_success_monkeypatch


def _png() -> bytes:
    """:return: a tiny image."""
    content = BytesIO()
    Image.new("RGB", (2, 2)).save(content, "PNG")
    return content.getvalue()


PNG = _png()


def _register(event, user, status=RegistrationStatus.Active):
    """Registers ``user`` to ``event``"""
    event.registrations.append(
        Registration(
            user_id=user.id,
            status=status,
            level=RegistrationLevels.Normal,
            is_self=True,
        )
    )
    db.session.commit()


def _created(response) -> Event:
    """:return: the event created or saved by a successful save."""
    assert response.status_code == 200, response.text
    event_id = response.json["url"].split("/")[2].split("-")[0]
    return db.session.get(Event, int(event_id))


def test_new_page(leader_client, event):
    """The editor of a new event gets the defaults and the past events."""
    props = read_props(leader_client.get("/collectives/add"))

    assert props["mode"] == "new"
    alpinisme = ActivityType.query.filter_by(name="Alpinisme").first()
    assert props["draft"]["activityIds"] == [alpinisme.id]
    assert props["draft"]["start"] is None
    assert props["draft"]["numSlots"] == 10
    assert props["draft"]["mainLeaderId"] == leader_client.user.id
    assert props["draft"]["guided"]["values"]["observations"] == ""
    assert props["pastEvents"][0]["duplicateUrl"] == (
        f"/collectives/{event.id}/duplicate"
    )
    assert props["pastEvents"][0]["activityName"] == "Alpinisme"
    assert props["urls"]["save"] == "/collectives/add"
    assert props["urls"]["create"] == "/collectives/add"


def test_badges_requiring_a_level(leader_client):
    """The badges which need a level are flagged."""
    props = read_props(leader_client.get("/collectives/add"))

    badges = {badge["id"]: badge for badge in props["options"]["badges"]}
    assert badges[BadgeIds.Practitioner]["requiresLevel"]
    assert badges[BadgeIds.Skill]["requiresLevel"]
    assert not badges[BadgeIds.Benevole]["requiresLevel"]


def test_new_page_with_several_activities(leader_client):
    """No activity is chosen for a leader of several activities."""
    promote_to_leader(leader_client.user, "Canyon")
    db.session.commit()

    props = read_props(leader_client.get("/collectives/add"))

    assert props["draft"]["activityIds"] == []


def _queries(client, url: str) -> int:
    """:return: the number of database queries needed to serve a page."""
    statements = []

    def record(*args):
        statements.append(args)

    db.session.expire_all()
    listen(db.engine, "before_cursor_execute", record)
    try:
        assert client.get(url).status_code == 200
    finally:
        remove(db.engine, "before_cursor_execute", record)
    return len(statements)


def test_past_events_queries(leader_client, event, event2, event3):
    """Listing more past events does not need more queries."""
    leader_client.get("/collectives/add")  # Queries only done once
    one_event = _queries(leader_client, "/collectives/add")

    for other in (event2, event3):
        other.leaders = [leader_client.user]
    db.session.commit()
    props = read_props(leader_client.get("/collectives/add"))

    assert len(props["pastEvents"]) == 3
    assert _queries(leader_client, "/collectives/add") == one_event


def test_create_with_everything(leader_client, enable_payment, enable_whatsapp_groups):
    """Prices, questions, WhatsApp link, restrictions, photo and uploads are saved
    with a new event."""
    draft = new_draft(
        leader_client,
        items=[{"id": None, "title": "Repas", "prices": [price(amount="12,5")]}],
        questions=[
            question(title="DVA ?", type="SingleChoice", choices=["Oui", " ", "Non"]),
            question(title="Remarque"),
        ],
        whatsappLink="https://chat.whatsapp.com/AbCdEf123456",
        restrictions=[
            {"kind": "license", "invert": False, "categories": ["T1"]},
            {
                "kind": "badge",
                "invert": True,
                "badgeId": int(BadgeIds.Suspended),
                "activityId": None,
                "level": None,
            },
            {"kind": "role", "invert": False, "roleId": None, "activityId": None},
        ],
        tagIds=[1, 6],
    )
    upload = leader_client.post(
        f"/api/upload/event/{draft['editSessionId']}",
        data={"image": (BytesIO(PNG), "plan.png")},
        content_type="multipart/form-data",
    )
    assert upload.status_code == 200

    event = _created(
        save(leader_client, "/collectives/add", draft, photo=(PNG, "photo.png"))
    )

    assert event.payment_items[0].title == "Repas"
    assert str(event.payment_items[0].prices[0].amount) == "12.50"
    assert [q.title for q in event.questions] == ["DVA ?", "Remarque"]
    assert event.questions[0].choices_array() == ["Oui", "Non"]
    assert event.whatsapp_invite_link == draft["whatsappLink"]
    assert event.user_group.license_conditions[0].license_category == "T1"
    assert event.user_group.badge_conditions[0].invert
    assert len(event.user_group.role_conditions) == 1
    assert sorted(tag.type for tag in event.tag_refs) == [1, 6]
    assert event.photo
    assert UploadedFile.query.one().event_id == event.id
    event.delete_photo()


def test_refused_price_creates_nothing(leader_client, enable_payment):
    """Nothing is saved when anything is refused."""
    draft = new_draft(
        leader_client,
        items=[{"id": None, "title": "Repas", "prices": [price(amount="1000000")]}],
    )
    assert errors(save(leader_client, "/collectives/add", draft)) == {"prices"}
    assert Event.query.count() == 0


def test_refused_price_changes_nothing(leader_client, paying_event, enable_payment):
    """An existing event is not modified when a price is refused."""
    url = f"/collectives/{paying_event.id}/edit"
    draft = editor_draft(leader_client, url)
    draft["title"] = "Changed"
    draft["items"][0]["prices"][0]["title"] = ""
    draft["questions"] = [question()]

    assert errors(save(leader_client, url, draft)) == {"prices"}
    db.session.expire_all()
    assert paying_event.title == "New collective paying"
    assert not paying_event.questions


@pytest.mark.parametrize(
    "changes,section",
    [
        ({"title": " "}, "title"),
        ({"title": "x" * 101}, "title"),
        ({"start": None}, "dates"),
        ({"end": in_days(9)}, "dates"),
        ({"numOnlineSlots": 2}, "registration"),
        (
            {
                "numOnlineSlots": 20,
                "registrationOpen": in_days(1),
                "registrationClose": in_days(2),
            },
            "places",
        ),
        (
            {
                "numWaitingList": 1,
                "registrationOpen": in_days(1),
                "registrationClose": in_days(11),
            },
            "registration",
        ),
        ({"numSlots": 0}, "places"),
        ({"tagIds": [1, 2, 3, 4]}, "tags"),
        ({"tagIds": [999]}, "tags"),
        ({"activityIds": []}, "activity"),
        ({"eventTypeId": 999}, "activity"),
        ({"mainLeaderId": 999}, "leaders"),
        ({"whatsappLink": "https://example.org"}, "whatsapp"),
        (
            {"restrictions": [{"kind": "license", "invert": 0, "categories": ["ZZ"]}]},
            "restrictions",
        ),
        ({"questions": [question(type="SingleChoice")]}, "questions"),
        ({"questions": [question(title="")]}, "questions"),
    ],
)
def test_refusals(leader_client, enable_whatsapp_groups, changes, section):
    """Each rule of an event is checked, and reported in its section."""
    draft = new_draft(leader_client, **changes)
    assert section in errors(save(leader_client, "/collectives/add", draft))
    assert Event.query.count() == 0


def test_invalid_photo(leader_client):
    """A file which is not an image refuses the whole save."""
    draft = new_draft(leader_client)
    for photo in ((b"not an image", "a.png"), (PNG, "a.txt")):
        response = save(leader_client, "/collectives/add", draft, photo=photo)
        assert errors(response) == {"photo"}
    assert Event.query.count() == 0


def test_too_large_request(leader_client, app):
    """A request above the upload limit gets a 413."""
    app.config["MAX_CONTENT_LENGTH"] = 1000
    draft = {"title": "x" * 5000}
    response = save(leader_client, "/collectives/add", draft)
    assert response.status_code == 413


def test_invalid_draft(leader_client):
    """A malformed draft is a bad request."""
    assert save(leader_client, "/collectives/add", {}).status_code == 400
    draft = new_draft(leader_client, start="tomorrow")
    assert save(leader_client, "/collectives/add", draft).status_code == 400
    draft = new_draft(leader_client, status="Unknown")
    assert save(leader_client, "/collectives/add", draft).status_code == 400
    assert Event.query.count() == 0


def test_invalid_leaders(leader_client, user2):
    """Only users allowed to create events can be leaders."""
    draft = new_draft(leader_client)
    draft["leaders"].append({"id": user2.id})
    assert errors(save(leader_client, "/collectives/add", draft)) == {"leaders"}


def test_busy_leader(leader_client, event):
    """A leader cannot lead two activities at the same time."""
    event.end = event.start.replace(hour=23)
    db.session.commit()
    draft = new_draft(
        leader_client,
        start=event.start.strftime("%Y-%m-%dT00:00"),
        end=event.end.strftime("%Y-%m-%dT23:00"),
    )
    assert errors(save(leader_client, "/collectives/add", draft)) == {"leaders"}


def test_leader_added_and_removed(leader_client, event, leader2_user):
    """A new leader is unregistered, and the main leader cannot be removed."""
    _register(event, leader2_user)
    url = f"/collectives/{event.id}/edit"
    draft = editor_draft(leader_client, url)
    draft["leaders"].append({"id": leader2_user.id})

    response = save(leader_client, url, draft)
    assert response.status_code == 200, response.text
    db.session.expire_all()
    assert leader2_user in event.leaders
    assert not event.registrations
    page = leader_client.get(response.json["url"], follow_redirects=True)
    assert "désinscrit(e)" in page.text

    draft["leaders"] = [{"id": leader2_user.id}]
    assert errors(save(leader_client, url, draft)) == {"leaders"}


def test_user_without_role(client, user1, event):
    """A user who cannot create events sees no editor and saves nothing."""
    login(client, user1)
    for url in ("/collectives/add", f"/collectives/{event.id}/edit"):
        assert client.get(url).status_code == 302
        assert save(client, url, {}).status_code == 403
    assert client.get(f"/collectives/{event.id}/duplicate").status_code == 302
    assert client.get(f"/api/event/{event.id}/content").status_code == 403


def test_leader_of_another_event(client, event, leader2_user):
    """A leader has no right on the event of another one."""
    login(client, leader2_user)
    url = f"/collectives/{event.id}/edit"
    assert client.get(url).status_code == 302
    assert save(client, url, {}).status_code == 403


def test_pending_refused_with_payments(leader_client, paying_event, enable_payment):
    """An event with payments cannot go back to pending."""
    paid = paying_event.payment_items[0].prices[0]
    db.session.add(Payment(buyer=leader_client.user, item_price=paid))
    db.session.commit()
    url = f"/collectives/{paying_event.id}/edit"
    draft = editor_draft(leader_client, url) | {"status": "Pending"}
    assert errors(save(leader_client, url, draft)) == {"status"}


def test_used_price_cannot_be_deleted(leader_client, paying_event, enable_payment):
    """A price already used is kept."""
    used = paying_event.payment_items[0].prices[0]
    db.session.add(Payment(buyer=leader_client.user, item_price=used))
    db.session.commit()
    url = f"/collectives/{paying_event.id}/edit"
    draft = editor_draft(leader_client, url)

    for items in ([], [draft["items"][0] | {"prices": []}]):
        assert errors(save(leader_client, url, draft | {"items": items})) == {"prices"}
    db.session.expire_all()
    assert len(paying_event.payment_items[0].prices) == 3


def test_answered_question_cannot_be_deleted(leader_client, event1_with_answers):
    """A question with answers is kept, the others can be deleted and reordered."""
    url = f"/collectives/{event1_with_answers.id}/edit"
    draft = editor_draft(leader_client, url)
    answered, other = draft["questions"]

    response = save(leader_client, url, draft | {"questions": [other]})
    assert errors(response) == {"questions"}
    response = save(leader_client, url, draft | {"questions": [other, answered]})
    assert response.status_code == 200, response.text
    db.session.expire_all()
    assert [q.id for q in event1_with_answers.questions] == [
        other["id"],
        answered["id"],
    ]
    response = save(leader_client, url, draft | {"questions": [answered]})
    assert response.status_code == 200, response.text
    db.session.expire_all()
    assert len(event1_with_answers.questions) == 1


def test_foreign_ids(leader_client, paying_event, event2, enable_payment):
    """Items, prices and questions of another event cannot be modified."""
    url = f"/collectives/{paying_event.id}/edit"
    item = editor_draft(leader_client, url)["items"][0]
    question_draft = question()
    other_url = f"/collectives/{event2.id}/edit"
    other = editor_draft(leader_client, other_url)
    other["questions"] = [question_draft]
    assert save(leader_client, other_url, other).status_code == 200
    db.session.expire_all()
    foreign_question = event2.questions[0].id

    for changes, section in (
        ({"items": [item]}, "prices"),
        (
            {"items": [{"id": None, "title": "New", "prices": [item["prices"][0]]}]},
            "prices",
        ),
    ):
        response = save(leader_client, other_url, other | changes)
        assert errors(response) == {section}

    draft = editor_draft(leader_client, url)
    draft["questions"] = [question(id=foreign_question)]
    assert errors(save(leader_client, url, draft)) == {"questions"}


def test_free_and_paid(leader_client, event1_with_reg, enable_payment):
    """Registrations wait for a payment when an event becomes paid, and are
    confirmed when it becomes free again."""
    db.session.commit()
    url = f"/collectives/{event1_with_reg.id}/edit"
    draft = editor_draft(leader_client, url)
    draft["items"] = [{"id": None, "title": "Repas", "prices": [price()]}]

    assert save(leader_client, url, draft).status_code == 200
    db.session.expire_all()
    statuses = {r.status for r in event1_with_reg.registrations}
    assert statuses == {RegistrationStatus.PaymentPending}

    draft = editor_draft(leader_client, url) | {"items": []}
    assert save(leader_client, url, draft).status_code == 200
    db.session.expire_all()
    assert not event1_with_reg.payment_items
    statuses = {r.status for r in event1_with_reg.registrations}
    assert statuses == {RegistrationStatus.Active}


def test_payments_disabled(leader_client, paying_event):
    """Without a payment provider, the prices of the draft are ignored."""
    url = f"/collectives/{paying_event.id}/edit"
    draft = editor_draft(leader_client, url) | {"items": []}
    assert save(leader_client, url, draft).status_code == 200
    db.session.expire_all()
    assert len(paying_event.payment_items[0].prices) == 3


def test_whatsapp_disabled(leader_client, event, disable_whatsapp_groups):
    """Without WhatsApp groups, the link of the draft is ignored."""
    url = f"/collectives/{event.id}/edit"
    draft = editor_draft(leader_client, url) | {"whatsappLink": "not a link"}
    assert save(leader_client, url, draft).status_code == 200
    assert event.whatsapp_invite_link is None


def test_duplicate_conditions_and_photo(leader_client, paying_event, enable_payment):
    """Price conditions on the duplicated event refer to the copy, and its photo is
    copied unless removed."""
    paying_event.photo = "source.jpg"
    db.session.commit()
    url = f"/collectives/{paying_event.id}/duplicate"
    draft = editor_draft(leader_client, url)
    draft |= {"start": in_days(33), "end": in_days(33, 11)}
    draft |= {
        "registrationOpen": in_days(-5),
        "registrationClose": in_days(5),
    }

    copy = _created(save(leader_client, "/collectives/add", draft))
    assert copy.photo == "source.jpg"
    leader_price = copy.payment_items[0].prices[1]
    assert leader_price.user_group.event_conditions[0].event_id == copy.id

    draft |= {"removePhoto": True, "start": in_days(40), "end": in_days(40, 11)}
    assert _created(save(leader_client, "/collectives/add", draft)).photo is None


def test_duplicate_is_confirmed(leader_client, event):
    """The copy of a cancelled event is not cancelled."""
    event.status = EventStatus.Cancelled
    db.session.commit()

    props = read_props(leader_client.get(f"/collectives/{event.id}/duplicate"))

    assert props["draft"]["status"] == "Confirmed"


def test_duplicate_gives_source_dates(leader_client, event):
    """The copy has no dates, but knows those of its source to keep times and length."""
    props = read_props(leader_client.get(f"/collectives/{event.id}/duplicate"))

    assert props["draft"]["start"] is None
    assert props["source"]["start"] == event.start.isoformat(timespec="minutes")
    assert props["source"]["end"] == event.end.isoformat(timespec="minutes")


def test_main_leader_replaced_and_removed(leader_client, event, leader2_user):
    """The former main leader can be removed by the save which replaces them."""
    url = f"/collectives/{event.id}/edit"
    draft = editor_draft(leader_client, url)
    draft |= {"leaders": [{"id": leader2_user.id}], "mainLeaderId": leader2_user.id}

    response = save(leader_client, url, draft)

    assert response.status_code == 200, response.text
    db.session.expire_all()
    assert event.leaders == [leader2_user]
    assert event.main_leader_id == leader2_user.id


def test_cancellation(
    leader_client, event1_with_reg, user1, mail_success_monkeypatch, enable_sanctions
):
    """Cancelling notifies the registered users and lifts their sanctions."""
    registration = event1_with_reg.registrations[0]
    registration.status = RegistrationStatus.UnJustifiedAbsentee
    db.session.add(
        Badge(
            user_id=user1.id,
            badge_id=BadgeIds.UnjustifiedAbsenceWarning,
            registration=registration,
        )
    )
    db.session.commit()
    url = f"/collectives/{event1_with_reg.id}/edit"
    draft = editor_draft(leader_client, url) | {"status": "Cancelled"}

    assert save(leader_client, url, draft).status_code == 200
    assert event1_with_reg.status == EventStatus.Cancelled
    assert mail_success_monkeypatch.sent_mail_count() == 1
    assert Badge.query.count() == 0


def test_waiting_list(
    leader_client, event1_with_reg_waiting_list, mail_success_monkeypatch
):
    """New online slots go to the waiting list, which is notified after the save."""
    event = event1_with_reg_waiting_list
    event.num_waiting_list = 2
    db.session.commit()
    url = f"/collectives/{event.id}/edit"
    draft = editor_draft(leader_client, url) | {"numOnlineSlots": 3}

    assert errors(save(leader_client, url, draft | {"title": ""})) == {"title"}
    assert mail_success_monkeypatch.sent_mail_count() == 0

    assert save(leader_client, url, draft).status_code == 200
    db.session.expire_all()
    assert len(event.active_registrations()) == 3
    assert mail_success_monkeypatch.sent_mail_count() == 1


def test_copy_content(leader_client, paying_event, event1_with_questions):
    """Prices and questions of an event can be copied, without ids nor uses."""
    content = leader_client.get(f"/api/event/{paying_event.id}/content").json
    assert content["start"] == paying_event.start.isoformat(timespec="minutes")
    assert content["items"][0]["id"] is None
    assert content["items"][0]["prices"][0]["amount"] == "12.50"

    url = f"/api/event/{paying_event.id}/content?target={event1_with_questions.id}"
    conditions = leader_client.get(url).json["items"][0]["prices"][1]["restrictions"]
    assert conditions[0]["eventId"] == event1_with_questions.id

    content = leader_client.get(f"/api/event/{event1_with_questions.id}/content").json
    assert [q["id"] for q in content["questions"]] == [None, None]
    assert content["questions"][0]["choices"] == ["A", "B", "C"]


def test_leader_search(leader_client, leader2_user):
    """Leaders are found with their activities."""
    name = leader2_user.first_name
    response = leader_client.get(f"/api/available_leaders/autocomplete/?q={name}")
    alpinisme = ActivityType.query.filter_by(name="Alpinisme").first()
    assert response.json[0]["name"] == leader2_user.full_name()
    assert response.json[0]["activityIds"] == [alpinisme.id]
    assert "license" not in response.json[0]


def test_edit_page(leader_client, event, enable_whatsapp_groups):
    """The editor of an event gets its current values."""
    _register(event, leader_client.user)
    props = read_props(leader_client.get(f"/collectives/{event.id}/edit"))
    assert props["mode"] == "edit"
    assert props["registeredCount"] == 1
    assert props["whatsappHelp"]["groupName"].startswith(event.title)
    assert props["draft"]["start"].endswith("T00:00")
    assert props["urls"]["duplicate"] == f"/collectives/{event.id}/duplicate"
