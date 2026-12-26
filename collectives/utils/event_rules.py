"""Rules an event must follow when it is created or modified."""

from operator import attrgetter

import sqlalchemy
from flask_login import current_user

from collectives.models import ActivityType, Event, EventType, User
from collectives.models.event import event_activities_without_leaders

MAX_EVENT_TAGS = 3
"""Maximum number of tags of an event"""


def available_event_types(
    source_event_type: EventType, leaders: list[User]
) -> list[EventType]:
    """Returns all available event types given the current leaders.
    This means:

     - All existing event types if the current user is a moderator
     - All existing event types if all of the current leaders can lead at least one activity
     - All event types that do not require an activity in other cases, plus the source event
       type if provided

    :param source_event_type: Event type to unconditionally include
    :param leaders: List of leaders currently added to the event
    :return: Available event types
    """

    query = EventType.query

    if current_user.is_moderator():
        return query.all()
    if all(l.is_leader() for l in leaders):
        return query.all()

    query_filter = sqlalchemy.not_(EventType.requires_activity)
    if source_event_type:
        query_filter = sqlalchemy.or_(
            query_filter, EventType.id == source_event_type.id
        )
    query = query.filter(query_filter)
    return query.all()


def available_activities(
    activities: list[ActivityType],
    leaders: list[User],
    event_type: EventType,
    multi_activity_mode: bool,
) -> list[ActivityType]:
    """Creates a list of activities theses leaders can lead.

    It contains the activities leaders of this event can lead, plus activities given
    in parameters (usually, in case of event modification, it is the event
    activity). In any case, if the current user has a moderator role (admin or
    moderator), it will return all activities.

    :param activities: list of activities that will always appears in the list
    :param leaders: list of leader used to build activity list. Must not be empty
    :param event_type: the type of the event
    :param multi_activity_mode: whether this is a multi-actiivty event
    :return: List of authorized activities
    """
    if current_user.is_moderator():
        return ActivityType.get_all_types()

    # Gather unique activities
    need_leader = event_type.requires_activity
    combine = set.union if multi_activity_mode else set.intersection
    choices = combine(
        *(leader.get_organizable_activities(need_leader) for leader in leaders)
    )

    # Always include existing activities
    choices = list(choices | set(activities))
    choices.sort(key=attrgetter("kind", "order", "name", "id"))
    return choices


def event_leaders_errors(
    activities: list[ActivityType],
    leaders: list[User],
    event_type: EventType,
    multi_activity_mode: bool,
) -> list[str]:
    """Checks whether all activities have a valid leader.

    :param multi_activity_mode: If `False`, check that all `leaders` can lead the
        (single) activity in `activities`. If `True`, check that each activity in
        `activities` can be lead by one of the `leaders`.
    :param activities: List of activities to check.
    :param leaders: List of leaders.
    :param event_type: Type of the event.
    :return: The error messages, empty if the leaders are valid.
    """

    if current_user.is_moderator():
        return []

    if multi_activity_mode:
        if not leaders:
            return ["Au moins un encadrant doit être défini"]
        problems = event_activities_without_leaders(activities, leaders, event_type)
        if not problems:
            return []
        if len(problems) == 1:
            return [
                f"Aucun encadrant valide n'a été défini pour l'activité {problems[0].name}"
            ]
        names = ", ".join(a.name for a in problems)
        return [f"Aucun encadrant valide n'a été défini pour les activités {names}"]

    # Single activity mode: all leaders must be able to lead this activity
    if len(activities) != 1:
        return ["Une seule activité doit être définie"]

    problems = [
        leader for leader in leaders if not leader.can_lead_activity(activities[0])
    ]
    if not problems:
        return []
    if len(problems) == 1:
        return [
            f"{problems[0].full_name()} ne peut pas encadrer l'activité {activities[0].name}"
        ]
    names = ", ".join(u.full_name() for u in problems)
    return [f"{names} ne peuvent pas encadrer l'activité {activities[0].name}"]


def dates_and_slots_errors(event: Event) -> list[tuple[str, str]]:
    """Checks whether the various dates and numbers of slots of an event are valid:

    - Event start is before event end
    - Registration are set if there is online slots
    - Registration is before event...

    :param event: Event to check, with a start and an end.
    :return: The ``(section, message)`` of each error.
    """
    errors = []
    if not event.starts_before_ends():
        errors.append(
            ("dates", "La date de début doit être antérieure à la date de fin")
        )
    if event.num_online_slots <= 0 and event.num_waiting_list <= 0:
        if event.num_online_slots < 0:
            errors.append(
                ("places", "Le nombre de places par internet ne peut être négatif")
            )
        return errors

    if not event.has_defined_registration_date():
        errors.append(
            (
                "registration",
                "Les date de début ou fin d'ouverture ou de fermeture d'inscription ne "
                "peuvent être nulles si les inscriptions par Internet (et/ou la liste "
                "d'attente) sont activées.",
            )
        )
    else:
        if not event.opens_before_closes():
            errors.append(
                (
                    "registration",
                    "Les inscriptions internet doivent ouvrir avant de terminer",
                )
            )
        if not event.closes_before_starts():
            # May need to be relaxed for special events. See #159
            errors.append(
                (
                    "registration",
                    "Les inscriptions internet doivent se terminer avant le début de "
                    "l'événement",
                )
            )
        elif not event.opens_before_ends():
            errors.append(
                (
                    "registration",
                    "Les inscriptions internet doivent ouvrir avant la fin de l'événement",
                )
            )
    if event.num_slots < event.num_online_slots:
        errors.append(
            (
                "places",
                "Le nombre de places internet ne doit pas dépasser le nombre de places total",
            )
        )
    return errors
