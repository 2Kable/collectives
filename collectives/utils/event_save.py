"""Saving of the draft sent by the event editor."""

from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from flask import current_app
from flask_login import current_user
from werkzeug.datastructures import FileStorage

from collectives.models import (
    ActivityType,
    Configuration,
    Event,
    EventStatus,
    EventTag,
    EventType,
    EventVisibility,
    PaymentItem,
    Question,
    QuestionType,
    UploadedFile,
    User,
    UserGroup,
    db,
    photos,
)
from collectives.models.payment import ItemPrice, payments_enabled
from collectives.utils.event_conditions import user_group_from_json
from collectives.utils.event_rules import (
    MAX_EVENT_TAGS,
    available_activities,
    available_event_types,
    dates_and_slots_errors,
    event_leaders_errors,
)
from collectives.utils.misc import is_valid_image
from collectives.utils.time import current_time
from collectives.utils.whatsapp import normalize_whatsapp_invite_link

TITLE_MAX_LENGTH = 100
SHORT_TEXT_MAX_LENGTH = 256
SESSION_ID_MAX_LENGTH = 36


class InvalidDraft(Exception):
    """The draft does not have the expected structure."""


class Errors(list):
    """Errors of a draft, as ``{section, message}``."""

    def add(self, section: str, message: str):
        """Adds an error.

        :param section: Section of the editor the error belongs to.
        :param message: Message for the user.
        """
        self.append({"section": section, "message": message})


@dataclass
class _Context:
    """State shared by the steps of a save."""

    event: Event
    draft: dict
    errors: Errors
    is_new: bool
    source: Event | None
    """Duplicated event, when creating a copy"""
    messages: list[tuple[str, str]] = field(default_factory=list)
    """``(message, category)`` to show once the event is saved"""


def _date_time(value: str | None) -> datetime | None:
    """Reads a local time without zone."""
    if not value:
        return None
    result = datetime.fromisoformat(value)
    if result.tzinfo:
        raise ValueError("Unexpected time zone")
    return result


def _date(value: str | None) -> date | None:
    """Reads a date."""
    return date.fromisoformat(value) if value else None


def _set_leaders_and_activities(context: _Context) -> tuple | None:
    """Reads and checks the event type, the leaders and the activities.

    :return: The ``(event type, leaders, activities, multi activity mode)`` to
        set, or None if the other checks cannot be run.
    """
    draft, errors, event = context.draft, context.errors, context.event

    leader_ids = [int(leader["id"]) for leader in draft["leaders"]]
    users = User.query.filter(User.id.in_(leader_ids)).all()
    users = {user.id: user for user in users}
    leaders = []
    for leader_id in dict.fromkeys(leader_ids):
        leader = users.get(leader_id)
        if leader is None or not leader.can_create_events():
            errors.add("leaders", "Encadrant invalide")
            continue
        leaders.append(leader)
    if int(draft["mainLeaderId"]) not in [leader.id for leader in leaders]:
        errors.add("leaders", "Un encadrant responsable doit être défini")
    if errors:
        return None

    source_type = None if context.is_new else event.event_type
    source_activities = [] if context.is_new else list(event.activity_types)
    event_types = available_event_types(source_type, leaders)
    event_type = db.session.get(EventType, int(draft["eventTypeId"]))
    if event_type not in event_types:
        errors.add("activity", "Type d'événement non autorisé")
        return None

    multi = bool(draft["multiActivities"]) or not event_type.requires_activity
    activity_ids = [int(i) for i in draft["activityIds"]]
    activities = ActivityType.query.filter(ActivityType.id.in_(activity_ids)).all()
    if event_type.requires_activity and not activities:
        errors.add(
            "activity",
            f"Un événement de type {event_type.name} requiert au moins une activité",
        )
        return None
    choices = available_activities(source_activities, leaders, event_type, multi)
    if len(activities) != len(set(activity_ids)) or not set(activities) <= set(choices):
        errors.add("activity", "Activité non autorisée")
        return None
    return event_type, leaders, activities, multi


def _set_fields(context: _Context):
    """Reads and checks the fields which only depend on the draft."""
    draft, errors, event = context.draft, context.errors, context.event

    title = str(draft["title"]).strip()
    if not title:
        errors.add("title", "Le titre est obligatoire")
    elif len(title) > TITLE_MAX_LENGTH:
        errors.add(
            "title", f"Le titre ne doit pas dépasser {TITLE_MAX_LENGTH} caractères"
        )
    event.title = title
    event.description = str(draft["description"])

    status = EventStatus[draft["status"]]
    if status == EventStatus.Pending and not context.is_new and event.has_payments():
        errors.add(
            "status",
            "Un événement avec des paiements ne peut pas être remis en attente",
        )
    event.status = status
    event.visibility = EventVisibility[draft["visibility"]]

    for attribute, key, minimum, label in (
        ("num_slots", "numSlots", 1, "Le nombre de places"),
        ("num_online_slots", "numOnlineSlots", 0, "Le nombre de places par internet"),
        ("num_waiting_list", "numWaitingList", 0, "La taille de la liste d'attente"),
    ):
        value = draft[key]
        if value is None or int(value) < minimum:
            errors.add("places", f"{label} doit être au moins égal à {minimum}")
            value = minimum
        setattr(event, attribute, int(value))
    event.include_leaders_in_counts = bool(draft["includeLeadersInCounts"])
    event.show_all_badges = bool(draft["showAllBadges"])

    event.start = _date_time(draft["start"])
    event.end = _date_time(draft["end"])
    event.registration_open_time = _date_time(draft["registrationOpen"])
    event.registration_close_time = _date_time(draft["registrationClose"])
    if event.start is None or event.end is None:
        errors.add("dates", "Les dates de début et de fin sont obligatoires")
    else:
        for section, message in dates_and_slots_errors(event):
            errors.add(section, message)


def _tags(context: _Context) -> list[int]:
    """:return: the checked tag types of the draft."""
    tags = list(dict.fromkeys(int(tag) for tag in context.draft["tagIds"]))
    if not set(tags) <= set(EventTag.all()):
        context.errors.add("tags", "Label inconnu")
    if len(tags) > MAX_EVENT_TAGS:
        context.errors.add("tags", f"Maximum {MAX_EVENT_TAGS} labels")
    return tags


def _check_photo(context: _Context, photo: FileStorage | None):
    """Checks that the uploaded photo is an image."""
    if photo is None:
        return
    allowed = photos.file_allowed(photo, photo.filename.lower())
    if not allowed or not is_valid_image(photo.stream):
        context.errors.add(
            "photo", "La photo téléchargée n'est pas dans un format d'image valide"
        )


def _set_whatsapp_link(context: _Context):
    """Sets the WhatsApp group link, if the club uses WhatsApp groups."""
    if not Configuration.WHATSAPP_GROUPS_ENABLED:
        return
    try:
        context.event.whatsapp_invite_link = normalize_whatsapp_invite_link(
            str(context.draft["whatsappLink"]).strip()
        )
    except ValueError:
        context.errors.add(
            "whatsapp",
            "Le lien doit être un lien d'invitation WhatsApp, "
            "de la forme https://chat.whatsapp.com/…",
        )


def _assign_conditions(target: UserGroup, source: UserGroup):
    """Replaces the conditions of a group by those of another one."""
    for name in (
        "role_conditions",
        "badge_conditions",
        "event_conditions",
        "license_conditions",
        "license_seniority_conditions",
    ):
        # Copies, so that the source group is not saved along
        setattr(
            target, name, [condition.clone() for condition in getattr(source, name)]
        )


def _set_restrictions(context: _Context):
    """Sets the registration restrictions."""
    try:
        group = user_group_from_json(context.draft["restrictions"])
    except ValueError as err:
        context.errors.add("restrictions", str(err))
        return
    event = context.event
    if not group.has_conditions():
        if event.user_group is not None:
            event.user_group = None
    elif event.user_group is None:
        event.user_group = group
    else:
        _assign_conditions(event.user_group, group)


def _check_leaders(context: _Context, previous: tuple[set, set], multi: bool):
    """Checks the leaders against the other fields of the event, and removes the
    registrations of the new leaders.

    :param context: State of the save.
    :param previous: Leaders and activities of the event before the changes.
    :param multi: Whether the event is in multi activity mode.
    """
    event, errors = context.event, context.errors
    previous_leaders, previous_activities = previous
    leaders = set(event.leaders)
    has_changed_leaders = bool(leaders ^ previous_leaders)

    if set(event.activity_types) - previous_activities or has_changed_leaders:
        for message in event_leaders_errors(
            event.activity_types, event.leaders, event.event_type, multi
        ):
            errors.add("leaders", message)

    # For collectives-like event types,
    # check that leaders don't already lead another activity at this time
    if event.event_type.requires_activity and event.start and event.end:
        for leader in event.leaders:
            if not leader.can_lead_on(event.start, event.end, event.id):
                errors.add(
                    "leaders",
                    f"{leader.full_name()} encadre déjà une activité à cette date",
                )

    for removed_leader in previous_leaders - leaders:
        if not event.can_remove_leader(removed_leader):
            errors.add(
                "leaders",
                f"Impossible de supprimer l'encadrant: {removed_leader.full_name()}",
            )

    if errors or not has_changed_leaders:
        return
    # Remove registration associated to leaders (#327)
    for leader in event.leaders:
        registrations = event.existing_registrations(leader)
        if registrations:
            context.messages.append(
                (
                    f"{leader.full_name()} a été désinscrit(e) de l'événement car "
                    "il/elle a été ajouté(e) comme encadrant(e).",
                    "message",
                )
            )
        for registration in registrations:
            event.registrations.remove(registration)


def _short_text(context: _Context, section: str, value: str, label: str) -> str:
    """:return: a mandatory short text, adding an error if it is refused."""
    value = str(value).strip()
    if not value:
        context.errors.add(section, f"{label} est obligatoire")
    elif len(value) > SHORT_TEXT_MAX_LENGTH:
        context.errors.add(
            section,
            f"{label} ne doit pas dépasser {SHORT_TEXT_MAX_LENGTH} caractères",
        )
    return value


def _set_price(context: _Context, price: ItemPrice, data: dict):
    """Sets the fields of a price."""
    errors = context.errors
    price.title = _short_text(context, "prices", data["title"], "Le nom du tarif")
    price.enabled = bool(data["enabled"])
    price.start_date = _date(data["startDate"])
    price.end_date = _date(data["endDate"])

    max_uses = int(data["maxUses"] or 0)
    if max_uses < 0:
        errors.add("prices", "Le nombre de places du tarif ne peut être négatif")
    price.max_uses = max_uses or None

    maximum = current_app.config["PAYMENTS_MAX_PRICE"]
    try:
        amount = Decimal(str(data["amount"]).replace(",", "."))
    except InvalidOperation:
        amount = None
    if amount is None or not amount.is_finite() or not 0 <= amount <= maximum:
        errors.add("prices", f"Le prix doit être compris entre 0 et {maximum} euros.")
    else:
        price.set_amount(amount.quantize(Decimal("0.01")))

    conditions = data["restrictions"]
    if context.source is not None:
        # Conditions on the duplicated event now refer to the copy
        conditions = [
            condition | {"eventId": context.event.id}
            if condition["kind"] == "event"
            and int(condition["eventId"]) == context.source.id
            else condition
            for condition in conditions
        ]
    try:
        group = user_group_from_json(conditions)
    except ValueError as err:
        errors.add("prices", str(err))
        return
    if price.user_group is None:
        price.user_group = group
    else:
        _assign_conditions(price.user_group, group)


def _set_prices(context: _Context):
    """Applies the payment items and prices of the draft."""
    event, errors = context.event, context.errors
    was_paid = event.requires_payment()
    items = {item.id: item for item in event.payment_items}
    titles = set()
    kept_items = set()

    for data in context.draft["items"]:
        title = _short_text(context, "prices", data["title"], "L'intitulé de l'objet")
        if title.lower() in titles:
            errors.add("prices", f"Plusieurs objets portent le nom '{title}'")
        titles.add(title.lower())

        if data["id"] is None:
            item = PaymentItem()
            prices = {}
            if not data["prices"]:
                errors.add("prices", f"L'objet '{title}' n'a aucun tarif")
            event.payment_items.append(item)
        else:
            item = items.get(int(data["id"]))
            if item is None or item in kept_items:
                errors.add("prices", "Données incorrectes")
                continue
            prices = {price.id: price for price in item.prices}
        item.title = title
        kept_items.add(item)

        kept_prices = set()
        for price_data in data["prices"]:
            if price_data["id"] is None:
                price = ItemPrice(update_time=current_time())
                item.prices.append(price)
            else:
                price = prices.get(int(price_data["id"]))
                if price is None or price in kept_prices:
                    errors.add("prices", "Données incorrectes")
                    continue
            kept_prices.add(price)
            _set_price(context, price, price_data)

        _delete_prices(
            context, item, [p for p in prices.values() if p not in kept_prices]
        )

    for item in items.values():
        if item not in kept_items:
            _delete_prices(context, item, list(item.prices))

    if errors or not event.registrations:
        return
    if not was_paid and event.requires_payment():
        event.set_registrations_pending_payment()
        context.messages.append(
            (
                "L'événement est devenu payant ; les inscriptions existantes sont "
                "passées 'en attente'. Elles ne seront validées qu'après paiement "
                "en ligne sur la page de l'événement ou saisie manuelle par un "
                "encadrant.",
                "info",
            )
        )
    elif was_paid and not event.requires_payment():
        event.confirm_registrations_pending_payment()
        context.messages.append(
            (
                "L'événement est devenu gratuit ; les inscriptions existantes en "
                "attente de paiement sont passées 'confirmées'.",
                "info",
            )
        )


def _delete_prices(context: _Context, item: PaymentItem, prices: list[ItemPrice]):
    """Deletes unused prices of an item, and the item if it has no price left."""
    for price in prices:
        if price.payments:
            context.errors.add(
                "prices",
                f'Impossible de supprimer le tarif "{item.title} {price.title}" '
                "car il a déjà été utilisé",
            )
            continue
        item.prices.remove(price)
    if prices and not item.prices:
        context.event.payment_items.remove(item)


def _set_questions(context: _Context):
    """Applies the questions of the draft, in their order."""
    event, errors = context.event, context.errors
    questions = {question.id: question for question in event.questions}
    kept = set()

    for order, data in enumerate(context.draft["questions"]):
        if data["id"] is None:
            question = Question()
            event.questions.append(question)
        else:
            question = questions.get(int(data["id"]))
            if question is None or question in kept:
                errors.add("questions", "Données invalides")
                continue
        kept.add(question)
        question.title = _short_text(
            context, "questions", data["title"], "L'intitulé de la question"
        )
        question.description = str(data["description"]).strip()
        question.question_type = QuestionType[data["type"]]
        question.required = bool(data["required"])
        question.enabled = bool(data["enabled"])
        question.order = order
        try:
            question.choices = Question.clean_choices(
                question.question_type, "\n".join(str(c) for c in data["choices"])
            )
        except ValueError as err:
            errors.add("questions", str(err))

    for question in questions.values():
        if question in kept:
            continue
        if question.answers:
            errors.add(
                "questions",
                f'Impossible de supprimer la question "{question.title}" '
                "car des réponses y existent déjà.",
            )
            continue
        event.questions.remove(question)


def _attach_uploads(context: _Context):
    """Links the files uploaded during the editing session to the event."""
    session_id = context.draft["editSessionId"]
    if not isinstance(session_id, str) or len(session_id) > SESSION_ID_MAX_LENGTH:
        raise ValueError("Invalid editing session")
    if not session_id:
        return
    for upload in UploadedFile.query.filter_by(session_id=session_id).all():
        upload.event_id = context.event.id


def _save(context: _Context, photo: FileStorage | None):
    """Checks the draft and applies it to the event, adding the errors found."""
    event, errors = context.event, context.errors
    previous = (set(event.leaders), set(event.activity_types))

    values = _set_leaders_and_activities(context)
    if values is None:
        return
    event.event_type, leaders, activities, multi = values
    event.leaders = leaders
    event.activity_types = activities
    event.main_leader_id = int(context.draft["mainLeaderId"])

    _set_fields(context)
    _set_restrictions(context)
    _set_whatsapp_link(context)
    _check_photo(context, photo)
    tags = _tags(context)
    _check_leaders(context, previous, multi)
    if errors:
        return

    event.set_rendered_description(event.description)
    event.tag_refs = [EventTag(tag) for tag in tags]
    db.session.add(event)
    # The id of a new event is needed by the conditions of its prices and its photo
    db.session.flush()

    if payments_enabled():
        _set_prices(context)
    _set_questions(context)
    if errors:
        return
    _attach_uploads(context)

    # Files are changed last, once nothing can be refused
    remove_photo = bool(context.draft["removePhoto"])
    if remove_photo:
        event.delete_photo()
    if photo is not None:
        event.save_photo(photo)
    elif context.source is not None and not remove_photo:
        event.photo = context.source.photo


def apply_draft(
    event: Event, draft: dict, photo: FileStorage | None
) -> tuple[Errors, list[tuple[str, str]]]:
    """Checks a draft of the event editor and applies it to an event.

    Nothing is committed: the caller commits if there is no error, and rolls back
    otherwise. The current user must have edit rights on the event.

    :param event: Event to modify, or a new one.
    :param draft: Decoded ``EventDraft``, with ``editSessionId`` and
        ``duplicateEventId``.
    :param photo: Uploaded photo, if any.
    :return: The errors, and the ``(message, category)`` to flash once the event is
        committed.
    :raises InvalidDraft: If the draft does not have the expected structure.
    """
    is_new = event.id is None
    try:
        source = None
        if is_new and draft["duplicateEventId"]:
            source = db.session.get(Event, int(draft["duplicateEventId"]))
        context = _Context(event, draft, Errors(), is_new, source)
        with db.session.no_autoflush:  # Prevent saving changes while validating
            _save(context, photo)
    except (KeyError, TypeError, ValueError) as err:
        raise InvalidDraft(str(err)) from err
    return context.errors, context.messages
