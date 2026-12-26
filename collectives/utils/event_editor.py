"""Properties of the ``EventEditor`` React island.

The structure is described in ``frontend/src/types/eventEditor.ts``.
"""

from dataclasses import asdict
from datetime import datetime
from uuid import uuid4

from flask import current_app, url_for
from flask_login import current_user
from sqlalchemy.orm import selectinload

from collectives.api.common import avatar_url
from collectives.models import (
    ActivityType,
    BadgeIds,
    Configuration,
    Event,
    EventStatus,
    EventTag,
    EventType,
    EventVisibility,
    PaymentItem,
    Question,
    RoleIds,
    User,
)
from collectives.models.payment import ItemPrice, payments_enabled
from collectives.models.upload import documents
from collectives.utils import guided_description
from collectives.utils.event_conditions import (
    condition_event_ids,
    conditions_to_json,
    event_titles,
)
from collectives.utils.event_rules import (
    MAX_EVENT_TAGS,
    available_activities,
    available_event_types,
)


def _icon_url(name: str) -> str:
    """:return: the url of a club icon."""
    return url_for("static", filename=f"caf/icon/{name}.svg")


def _local_time(value: datetime | None) -> str | None:
    """:return: a time without zone, as ``2027-01-16T08:00``."""
    return value.isoformat(timespec="minutes") if value else None


def leader_to_json(user: User) -> dict:
    """Describes a leader for the editor.

    :param user: The leader.
    :return: The leader, with the activities they can lead. Users without any
        leader role may only organize events which do not require an activity, so
        their organizer roles are listed instead.
    """
    if user.can_manage_all_activities():
        activity_ids = "all"
    else:
        activities = user.get_organizable_activities(need_leader=user.is_leader())
        activity_ids = sorted(activity.id for activity in activities)
    return {
        "id": user.id,
        "name": user.full_name(),
        "avatarUrl": avatar_url(user),
        "activityIds": activity_ids,
    }


def load_contents(event: Event) -> tuple[list[PaymentItem], list[Question]]:
    """Loads the payment items and questions of an event, with all that is needed
    to describe them.

    :param event: The event.
    :return: The payment items and the questions.
    """
    items = (
        PaymentItem.query.filter_by(event_id=event.id)
        .options(
            selectinload(PaymentItem.prices).selectinload(ItemPrice.payments),
            selectinload(PaymentItem.prices).selectinload(ItemPrice._user_group),
        )
        .order_by(PaymentItem.id)
        .all()
    )
    questions = (
        Question.query.filter_by(event_id=event.id)
        .options(selectinload(Question.answers))
        .order_by(Question.order, Question.id)
        .all()
    )
    return items, questions


def items_to_json(
    items: list[PaymentItem], titles: dict[int, str], copy: bool
) -> list[dict]:
    """Describes payment items for the editor.

    :param items: Payment items of an event.
    :param titles: Title of the events the price conditions refer to.
    :param copy: Whether the items are to be copied, without ids nor uses.
    :return: The items.
    """
    return [
        {
            "id": None if copy else item.id,
            "title": item.title,
            "prices": [
                {
                    "id": None if copy else price.id,
                    "title": price.title,
                    "amount": f"{price.amount:.2f}",
                    "startDate": price.start_date and price.start_date.isoformat(),
                    "endDate": price.end_date and price.end_date.isoformat(),
                    "maxUses": price.max_uses,
                    "enabled": price.enabled,
                    "restrictions": conditions_to_json(price.user_group, titles),
                    "useCount": 0 if copy else price.total_use_count(),
                }
                for price in item.prices
            ],
        }
        for item in items
    ]


def questions_to_json(questions: list[Question], copy: bool) -> list[dict]:
    """Describes questions for the editor.

    :param questions: Questions of an event.
    :param copy: Whether the questions are to be copied, without ids nor answers.
    :return: The questions.
    """
    return [
        {
            "id": None if copy else question.id,
            "title": question.title,
            "description": question.description,
            "type": question.question_type.name,
            "choices": question.choices_array() if question.choices else [],
            "required": question.required,
            "enabled": question.enabled,
            "answerCount": 0 if copy else len(question.answers),
        }
        for question in questions
    ]


def price_condition_titles(items: list[PaymentItem], *groups) -> dict[int, str]:
    """:return: the titles of the events referred to by the conditions of the prices
    and of the other given groups."""
    groups = [*groups, *(price.user_group for item in items for price in item.prices)]
    return event_titles(condition_event_ids(groups))


def _new_draft() -> dict:
    """:return: the draft of a new event, with its default values."""
    leaders = [current_user]
    event_type = available_event_types(None, leaders)[0]
    multi = not event_type.requires_activity
    activity_ids = []
    if not multi:
        choices = available_activities([], leaders, event_type, multi)
        if len(choices) == 1:
            activity_ids = [choices[0].id]

    columns = dict.fromkeys(current_app.config["CSV_COLUMNS"].keys(), "")
    return {
        "eventTypeId": event_type.id,
        "multiActivities": multi,
        "activityIds": activity_ids,
        "leaders": [leader_to_json(current_user)],
        "mainLeaderId": current_user.id,
        "title": "",
        "status": EventStatus.Confirmed.name,
        "visibility": EventVisibility.Licensed.name,
        "numSlots": int(Event.num_slots.default.arg),
        "numOnlineSlots": int(current_app.config["DEFAULT_ONLINE_SLOTS"]),
        "numWaitingList": 0,
        "includeLeadersInCounts": False,
        "start": None,
        "end": None,
        "registrationOpen": None,
        "registrationClose": None,
        "restrictions": [],
        "description": Configuration.DESCRIPTION_TEMPLATE.format(**columns),
        "tagIds": [],
        "showAllBadges": True,
        "removePhoto": False,
        "items": [],
        "questions": [],
        "whatsappLink": "",
    }


def _event_draft(event: Event, copy: bool) -> dict:
    """:return: the draft of an existing event, or of a copy of it."""
    items, questions = load_contents(event)
    titles = price_condition_titles(items, event.user_group)
    leaders = event.leaders or [current_user]
    main_leader_id = event.main_leader_id
    if main_leader_id not in [leader.id for leader in leaders]:
        main_leader_id = leaders[0].id
    activities = event.activity_types
    multi = (
        not event.event_type.requires_activity
        or len(activities) != 1
        or not all(leader.can_lead_activity(activities[0]) for leader in event.leaders)
    )
    tags = EventTag.all()
    dates = {
        "start": _local_time(event.start),
        "end": _local_time(event.end),
        "registrationOpen": _local_time(event.registration_open_time),
        "registrationClose": _local_time(event.registration_close_time),
    }
    if copy:
        dates = dict.fromkeys(dates)

    return {
        "eventTypeId": event.event_type_id,
        "multiActivities": multi,
        "activityIds": [activity.id for activity in activities],
        "leaders": [leader_to_json(leader) for leader in leaders],
        "mainLeaderId": main_leader_id,
        "title": event.title,
        "status": EventStatus.Confirmed.name if copy else event.status.name,
        "visibility": event.visibility.name,
        "numSlots": event.num_slots,
        "numOnlineSlots": event.num_online_slots,
        "numWaitingList": event.num_waiting_list,
        "includeLeadersInCounts": event.include_leaders_in_counts,
        **dates,
        "restrictions": conditions_to_json(event.user_group, titles),
        "description": event.description,
        "tagIds": [tag.type for tag in event.tag_refs if tag.type in tags],
        "showAllBadges": event.show_all_badges,
        "removePhoto": False,
        "items": items_to_json(items, titles, copy),
        "questions": questions_to_json(questions, copy),
        "whatsappLink": "" if copy else event.whatsapp_invite_link or "",
    }


def _badge_options(activities: list[ActivityType]) -> list[dict]:
    """:return: the badges, with their levels for each activity."""
    options = []
    for badge in BadgeIds:
        any_activity = badge.levels(include_defaults=False)
        levels = {
            "": {
                key: level
                for key, level in any_activity.items()
                if level.activity_id is None
            }
        }
        for activity in activities:
            levels[str(activity.id)] = {
                key: level
                for key, level in levels[""].items()
                if level.accepts_activity
            } | badge.levels(activity_id=activity.id, include_defaults=False)
        options.append(
            {
                "id": int(badge),
                "name": badge.display_name(),
                "hasLevel": any(levels.values()),
                "requiresLevel": badge.requires_level(),
                "levels": {
                    activity: [
                        {"id": key, "name": level.tagged_name()}
                        for key, level in values.items()
                    ]
                    for activity, values in levels.items()
                },
            }
        )
    return options


def _options(event: Event | None, draft: dict, template: str, fields: list) -> dict:
    """:return: the choices and limits of the editor."""
    leaders = event.leaders if event and event.leaders else [current_user]
    source_type = event.event_type if event else None
    activities = ActivityType.get_all_types()
    # The editor filters the activities according to the leaders; keep the ones
    # already set, which may be deprecated
    all_activities = activities + [
        a for a in (event.activity_types if event else []) if a not in activities
    ]
    types: list[EventType] = available_event_types(source_type, leaders)
    return {
        "types": [
            {
                "id": event_type.id,
                "name": event_type.name,
                "iconUrl": _icon_url(event_type.short),
                "requiresActivity": event_type.requires_activity,
                "licenseTypes": (
                    event_type.license_types.split(",")
                    if event_type.license_types
                    else []
                ),
            }
            for event_type in types
        ],
        "activities": [
            {"id": a.id, "name": a.name, "iconUrl": _icon_url(a.icon)}
            for a in all_activities
        ],
        "tags": [
            {"id": key, "name": tag["name"], "iconUrl": _icon_url(tag["short"])}
            for key, tag in EventTag.all().items()
        ],
        "maxTags": MAX_EVENT_TAGS,
        "roles": [{"id": int(role), "name": name} for role, name in RoleIds.choices()],
        "badges": _badge_options(activities),
        "licenses": [
            {"code": code, "name": name}
            for code, name in Configuration.LICENSE_CATEGORIES.items()
        ],
        "guidedFields": [asdict(field) for field in fields],
        "template": template,
        "paymentsEnabled": payments_enabled(),
        "whatsappEnabled": bool(Configuration.WHATSAPP_GROUPS_ENABLED),
        "maxPrice": current_app.config["PAYMENTS_MAX_PRICE"],
        "maxDocuments": Configuration.MAX_UPLOADS_PER_EVENT,
        "documentExtensions": list(documents.extensions),
        "maxDocumentBytes": current_app.config["MAX_CONTENT_LENGTH"],
        "isModerator": current_user.is_moderator(),
    }


def _past_events() -> list[dict]:
    """:return: the events led by the current user, latest first."""
    events = (
        Event.query.filter(Event.leaders.contains(current_user))
        .order_by(Event.start.desc())
        .all()
    )
    return [
        {
            "id": event.id,
            "title": event.title,
            "start": _local_time(event.start),
            "activityName": (
                ", ".join(a.name for a in event.activity_types)
                if event.activity_types
                else None
            ),
            "activityIconUrl": (
                _icon_url(event.activity_types[0].icon)
                if event.activity_types
                else None
            ),
            "duplicateUrl": url_for("event.duplicate", event_id=event.id),
        }
        for event in events
    ]


def _urls(event: Event | None, edit_session_id: str) -> dict:
    """:return: the urls used by the editor. ``event`` is the edited event."""
    if event is None:
        upload_target = {"edit_session_id": edit_session_id}
        documents_url = url_for("api.list_new_event_files", **upload_target)
        upload_url = url_for("api.upload_new_event_file", **upload_target)
        content_args = {}
        save_url = url_for("event.manage_event")
        cancel_url = url_for("event.index")
        duplicate_url = None
    else:
        documents_url = url_for("api.list_event_files", event_id=event.id)
        upload_url = url_for("api.upload_event_file", event_id=event.id)
        # Conditions of copied prices on their source event then refer to this one
        content_args = {"target": event.id}
        save_url = url_for("event.manage_event", event_id=event.id)
        cancel_url = url_for("event.view_event", event_id=event.id)
        duplicate_url = url_for("event.duplicate", event_id=event.id)

    content_url = url_for("api.event_editor_content", event_id=0, **content_args)
    return {
        "create": url_for("event.manage_event"),
        "save": save_url,
        "leaderSearch": url_for("api.autocomplete_available_leaders"),
        "eventSearch": url_for("api.autocomplete_event"),
        "eventContent": content_url.replace("/0/", "/{id}/"),
        "documents": documents_url,
        "upload": upload_url,
        # Lists the documents of the activities given as `activity_ids`
        "activityDocuments": documents_url,
        "duplicate": duplicate_url,
        "cancel": cancel_url,
    }


def event_editor_props(mode: str, event: Event | None = None) -> dict:
    """Builds the properties of the event editor.

    :param mode: ``new``, ``duplicate`` or ``edit``.
    :param event: The edited or duplicated event.
    :return: The properties.
    """
    copy = mode == "duplicate"
    edited = event if mode == "edit" else None
    draft = _new_draft() if event is None else _event_draft(event, copy)
    fields, template = guided_description.parse_template(
        Configuration.DESCRIPTION_TEMPLATE
    )
    values = guided_description.parse(draft["description"], fields, template)
    draft["guided"] = None if values is None else {"values": values}
    edit_session_id = str(uuid4())

    whatsapp_help = None
    if edited and Configuration.WHATSAPP_GROUPS_ENABLED:
        url = url_for("event.view_event", event_id=edited.id, _external=True)
        whatsapp_help = {
            "groupName": edited.whatsapp_group_name(),
            "groupDescription": edited.whatsapp_group_description(url),
        }

    photo = event.photo if event else None
    return {
        "mode": mode,
        "eventId": edited.id if edited else None,
        "draft": draft,
        "options": _options(event, draft, template, fields),
        "photoUrl": (
            url_for("images.fit", filename=photo, width=1100) if photo else None
        ),
        "source": (
            {
                "id": event.id,
                "title": event.title,
                "start": _local_time(event.start),
                "end": _local_time(event.end),
            }
            if copy
            else None
        ),
        "pastEvents": _past_events() if mode == "new" else [],
        "registeredCount": len(edited.active_registrations()) if edited else 0,
        "hasPayments": bool(edited and edited.has_payments()),
        "whatsappHelp": whatsapp_help,
        "editSessionId": edit_session_id,
        "urls": _urls(edited, edit_session_id),
    }
