"""Conversion of registration conditions between user groups and the event editor."""

from collectives.models import (
    ActivityType,
    BadgeIds,
    Configuration,
    Event,
    RoleIds,
    UserGroup,
    db,
)
from collectives.models.user_group import (
    GroupBadgeCondition,
    GroupEventCondition,
    GroupLicenseCondition,
    GroupLicenseSeniorityCondition,
    GroupRoleCondition,
)


def condition_event_ids(user_groups: list[UserGroup]) -> set[int]:
    """:return: the ids of the events referred to by the conditions of the groups."""
    return {
        condition.event_id
        for group in user_groups
        if group
        for condition in group.event_conditions
    }


def event_titles(event_ids: set[int]) -> dict[int, str]:
    """Loads the titles of several events at once.

    :param event_ids: Ids of the events.
    :return: The title of each existing event.
    """
    if not event_ids:
        return {}
    query = db.session.query(Event.id, Event.title).filter(Event.id.in_(event_ids))
    return dict(query.all())


def conditions_to_json(
    user_group: UserGroup | None, titles: dict[int, str]
) -> list[dict]:
    """Describes the conditions of a user group for the editor.

    :param user_group: Group to describe, if any.
    :param titles: Title of the events the conditions refer to.
    :return: The conditions.
    """
    if user_group is None:
        return []

    conditions = [
        {
            "kind": "role",
            "invert": c.invert,
            "roleId": int(c.role_id) if c.role_id else None,
            "activityId": c.activity_id,
        }
        for c in user_group.role_conditions
    ]
    conditions += [
        {
            "kind": "badge",
            "invert": c.invert,
            "badgeId": int(c.badge_id) if c.badge_id else None,
            "activityId": c.activity_id,
            "level": c.level,
        }
        for c in user_group.badge_conditions
    ]
    conditions += [
        {
            "kind": "event",
            "invert": c.invert,
            "eventId": c.event_id,
            "eventTitle": titles.get(c.event_id, ""),
            "isLeader": c.is_leader,
        }
        for c in user_group.event_conditions
    ]
    for invert in (False, True):
        categories = [
            c.license_category
            for c in user_group.license_conditions
            if c.invert == invert
        ]
        if categories:
            conditions.append(
                {"kind": "license", "invert": invert, "categories": categories}
            )
    conditions += [
        {"kind": "seniority", "invert": c.invert, "maxSeniority": c.max_seniority}
        for c in user_group.license_seniority_conditions
    ]
    return conditions


def _activity_id(value: int | None, activities: set[int]) -> int | None:
    """:return: the id of an existing activity, or None for any activity."""
    if not value:
        return None
    if value not in activities:
        raise ValueError("Activité invalide")
    return value


def user_group_from_json(conditions: list[dict]) -> UserGroup:
    """Builds the user group matching the conditions sent by the editor.

    :param conditions: Conditions of the draft.
    :return: A new group, possibly without condition.
    :raises ValueError: With a message for the user if a condition is refused.
    :raises KeyError: If a condition is malformed.
    :raises TypeError: If a condition is malformed.
    """
    group = UserGroup()
    activities = {a.id for a in ActivityType.get_all_types()}
    events = event_titles(
        {int(c["eventId"]) for c in conditions if c["kind"] == "event"}
    )

    for data in conditions:
        invert = bool(data["invert"])
        kind = data["kind"]
        if kind == "role":
            role_id = RoleIds(int(data["roleId"])) if data["roleId"] else None
            activity_id = _activity_id(data["activityId"], activities)
            if role_id is not None and not role_id.relates_to_activity():
                activity_id = None
            group.role_conditions.append(
                GroupRoleCondition(
                    role_id=role_id, activity_id=activity_id, invert=invert
                )
            )
        elif kind == "badge":
            badge_id = BadgeIds(int(data["badgeId"])) if data["badgeId"] else None
            activity_id = _activity_id(data["activityId"], activities)
            level = None
            if badge_id is not None:
                if not badge_id.accepts_activity():
                    activity_id = None
                level, activity_id = badge_id.validate_level(data["level"], activity_id)
            group.badge_conditions.append(
                GroupBadgeCondition(
                    badge_id=badge_id,
                    activity_id=activity_id,
                    level=level,
                    invert=invert,
                )
            )
        elif kind == "event":
            event_id = int(data["eventId"])
            if event_id not in events:
                raise ValueError("Événement inexistant")
            is_leader = data["isLeader"]
            group.event_conditions.append(
                GroupEventCondition(
                    event_id=event_id,
                    is_leader=None if is_leader is None else bool(is_leader),
                    invert=invert,
                )
            )
        elif kind == "license":
            for category in data["categories"]:
                if category not in Configuration.LICENSE_CATEGORIES:
                    raise ValueError(
                        f"'{category}' n'est pas une catégorie de licence FFCAM valide."
                    )
                group.license_conditions.append(
                    GroupLicenseCondition(license_category=category, invert=invert)
                )
        elif kind == "seniority":
            max_seniority = data["maxSeniority"]
            if max_seniority is None:
                raise ValueError(
                    "Indiquez l'ancienneté maximale de la restriction d'ancienneté."
                )
            if int(max_seniority) < 0 or group.license_seniority_conditions:
                raise ValueError("Restriction d'ancienneté invalide")
            group.license_seniority_conditions.append(
                GroupLicenseSeniorityCondition(
                    max_seniority=int(max_seniority), invert=invert
                )
            )
        else:
            raise TypeError(f"Unknown condition kind: {kind}")
    return group
