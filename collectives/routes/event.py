"""Module for event related route

This modules contains the /event Blueprint
"""

# pylint: disable=too-many-lines
import builtins
import json
from datetime import timedelta
from typing import List

from flask import (
    Blueprint,
    abort,
    current_app,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    url_for,
)
from flask_login import current_user
from markupsafe import Markup
from sqlalchemy.orm import joinedload, selectinload

from collectives.email_templates import (
    send_cancelled_event_notification,
    send_late_unregistration_notification,
    send_new_event_notification,
    send_reject_subscription_notification,
    send_unregister_notification,
    send_update_waiting_list_notification,
)
from collectives.forms import RegistrationForm
from collectives.forms.event import PaymentItemChoiceForm, WhatsappLinkForm
from collectives.forms.question import QuestionAnswersForm
from collectives.models import (
    ActivityKind,
    ActivityType,
    Badge,
    Configuration,
    Event,
    EventStatus,
    EventTag,
    EventType,
    EventVisibility,
    PaymentItem,
    Registration,
    RegistrationLevels,
    RegistrationStatus,
    UploadedFile,
    User,
    UserGroup,
    db,
    photos,
)
from collectives.models.event import (
    DuplicateRegistrationError,
    event_activities_without_leaders,
)
from collectives.models.payment import ItemPrice, Payment, payments_enabled
from collectives.models.question import QuestionAnswer
from collectives.models.user_group import GroupEventCondition
from collectives.routes.auth import get_bad_phone_message, login_manager
from collectives.utils import export
from collectives.utils.access import confidentiality_agreement, user_is, valid_user
from collectives.utils.crawlers import crawlers_catcher, is_crawler
from collectives.utils.event_editor import event_editor_props
from collectives.utils.event_save import InvalidDraft, apply_draft
from collectives.utils.misc import sanitize_file_name
from collectives.utils.render_markdown import markdown_to_html
from collectives.utils.time import current_time
from collectives.utils.url import slugify

blueprint = Blueprint("event", __name__, url_prefix="/collectives")
""" Event blueprint

This blueprint contains all routes for event display and management
"""


@blueprint.route("/")
@blueprint.route("/category/<int:activity_type_id>")
@blueprint.route("/category/<int:activity_type_id>-<string:name>")
@blueprint.route("/category/<string:name>")
def index(activity_type_id=None, name=""):
    """Event and website home page.

    :param int activity_type_id: Optional, ID of the activity_type to filter on.
    :param string title: Name of the activity type, only for URL cosmetic purpose.
    """

    filtered_activity = None
    if activity_type_id:
        filtered_activity = db.session.get(ActivityType, activity_type_id)
        # If name is empty, redirect to a more meaningful URL
        if filtered_activity and not name:
            return redirect(
                url_for(
                    "event.index",
                    activity_type_id=filtered_activity.id,
                    name=slugify(filtered_activity.name),
                )
            )
    elif name:
        filtered_name = slugify(name).replace("-", " ")
        filtered_activity = ActivityType.query.filter(
            ActivityType.name.ilike(f"%{filtered_name}%")
        ).first()
        # Redirect to a more robust URL
        if filtered_activity:
            return redirect(
                url_for(
                    "event.index",
                    activity_type_id=filtered_activity.id,
                    name=slugify(filtered_activity.name),
                )
            )

    event_types = EventType.get_all_types()
    activity_types = ActivityType.get_all_types()

    activity_groups = [
        {
            "kind": kind.name,
            "label": label,
            "items": [
                {"id": t.short, "name": t.name, "icon": t.icon}
                for t in activity_types
                if t.kind == kind
            ],
        }
        for kind, label in (
            (ActivityKind.Regular, "Activités"),
            (ActivityKind.Initiative, "Initiatives"),
            (ActivityKind.Service, "Services"),
        )
    ]
    activity_groups = [group for group in activity_groups if group["items"]]

    event_list_props = {
        "activityGroups": activity_groups,
        "eventTypes": [{"id": t.short, "name": t.name} for t in event_types],
        "eventTags": [
            {"id": tag["short"], "name": tag["name"]} for tag in EventTag.all().values()
        ],
        "eventStatusLabels": {
            str(int(status)): label
            for status, label in EventStatus.display_names().items()
        },
        "isAuthenticated": current_user.is_authenticated,
        "initialActivity": filtered_activity.short if filtered_activity else None,
        "siteParams": {
            "coverLogo": url_for(
                "static",
                filename=f"caf/esprit club alpin {Configuration.COVER_LOGO_COLOR}.png",
            ),
            "arrowDown": url_for(
                "static", filename="img/icon/ionicon/ios-arrow-down.svg"
            ),
            "bannerMessage": str(markdown_to_html(Configuration.BANNER_MESSAGE)),
        },
    }

    return render_template(
        "index.html",
        event_list_props=event_list_props,
    )


# Longer numbers cannot be an event id and would overflow the database integer
MAX_EVENT_NUMBER_DIGITS = 9


@blueprint.route("/goto")
@valid_user()
def goto():
    """Redirects to the event whose number is given in the `numero` argument.

    Only redirects: the event page applies its own access rules.
    """
    raw_number = request.args.get("numero", "").strip()
    if not raw_number.isdecimal() or len(raw_number) > MAX_EVENT_NUMBER_DIGITS:
        flash("Numéro de collective invalide.", "error")
        return redirect(url_for("event.index"))

    event_id = int(raw_number)
    if db.session.get(Event, event_id) is None:
        flash(f"Aucune collective ne porte le numéro {event_id}.", "error")
        return redirect(url_for("event.index"))

    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>")
@blueprint.route("/<int:event_id>-<name>")
@blueprint.route("/<int:event_id>-")
@crawlers_catcher("event.preview")
def view_event(event_id, name=""):
    """Display a specific event.

    If event name is not behind the event id, client will be redirected to an URL
    with both.

    :param int event_id: ID of the event to display.
    :param string name: Name of the event, only for URL cosmetic purpose.
    """
    # Many routes redirect here without the name: answer the redirection
    # before loading registrations and payment items.
    query = Event.query.filter_by(id=event_id)
    if name != "":
        query = query.options(
            joinedload(Event.registrations)
            .selectinload(Registration.user)
            .selectinload(User.roles),
            selectinload(Event.payment_items).selectinload(PaymentItem.prices),
        )
    event = query.first()

    if event is None or not event.is_visible_to(current_user):
        if not current_user.is_authenticated:
            return login_manager.unauthorized()

        flash("Événement inexistant", "error")
        return redirect(url_for("event.index"))

    # If name is empty, redirect to a more meaningful URL
    if name == "" and slugify(event.title) != "":
        return redirect(
            url_for(
                "event.view_event",
                event_id=event.id,
                name=slugify(event.title),
                **request.args,
            )
        )

    registered_user_ids = {registration.user_id for registration in event.registrations}
    if registered_user_ids and event.has_edit_rights(current_user):
        # Badges of registered users are displayed to the event staff only:
        # load them in one query rather than one per user.
        User.query.filter(User.id.in_(registered_user_ids)).options(
            selectinload(User.badges)
        ).all()

    register_user_form = (
        RegistrationForm() if event.has_edit_rights(current_user) else None
    )

    payment_item_choice_form = None
    if event.requires_payment():
        # If the user is not registered yet or is pending payment, prepare item choice form
        # Even if they cannot register, the form will be useful to display price info
        if not event.is_registered(current_user) or event.is_pending_payment(
            current_user
        ):
            payment_item_choice_form = PaymentItemChoiceForm(event)

    question_form = QuestionAnswersForm(event, current_user)

    whatsapp_link_form = None
    whatsapp_group_description = None
    if Configuration.WHATSAPP_GROUPS_ENABLED and event.has_edit_rights(current_user):
        whatsapp_link_form = WhatsappLinkForm(obj=event)
        if not event.whatsapp_invite_link:
            # Only displayed by the group creation steps
            whatsapp_group_description = event.whatsapp_group_description(
                url_for(
                    "event.view_event",
                    event_id=event.id,
                    name=slugify(event.title),
                    _external=True,
                )
            )

    return render_template(
        "event/event.html",
        event=event,
        photos=photos,
        current_time=current_time(),
        current_user=current_user,
        register_user_form=register_user_form,
        payment_item_choice_form=payment_item_choice_form,
        question_form=question_form,
        whatsapp_link_form=whatsapp_link_form,
        whatsapp_group_description=whatsapp_group_description,
        sort_key=request.args.get("sort_key", "id"),
        possible_sort_keys={
            "user.last_name,user.first_name": "nom",
            "user.first_name,user.last_name": "prénom",
            "status,id": "statut",
            "id": "ordre d'inscription",
        },
    )


@blueprint.route("/<int:event_id>/export_registered_users")
@valid_user()
@confidentiality_agreement()
def export_list_of_registered_users(event_id):
    """Create an Excel document with the contact information of registered users at an event.

    Only accessible to a user with edit right on this page (at least the leader). It
    contains personnal information on subscribed users.

    :param int event_id: Primary key of the event.
    :return: The Excel file with the users informations.
    """
    event = db.session.get(Event, event_id)

    if event is None or not event.has_edit_rights(current_user):
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.index"))

    out = export.export_users_registered(event)

    filename = sanitize_file_name(event.title)
    club_name = sanitize_file_name(Configuration.CLUB_NAME)

    return send_file(
        out,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        download_name=f"{club_name} - Collective {filename}.xlsx",
        as_attachment=True,
    )


@blueprint.route("/<int:event_id>/print")
@valid_user()
@confidentiality_agreement()
def print_event(event_id):
    """Display an event summary webpage to be printed.

    Only accessible to a user with edit right on this page (at least the leader). It
    contains personnal information on subscribed users.

    :param int event_id: Primary key of the event to print.
    """
    event = db.session.get(Event, event_id)

    if event is None or not event.has_edit_rights(current_user):
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.index"))

    activity_names = [at.name for at in event.activity_types]
    return render_template(
        "event/print_event.html",
        event=event,
        description=event.rendered_description,
        activity_names=activity_names,
    )


@blueprint.route("/add", methods=["GET"])
@blueprint.route("/<int:event_id>/edit", methods=["GET"])
@valid_user()
@confidentiality_agreement()
def manage_event(event_id=None):
    """Event creation and modification page.

    If an ``event_id`` is given, it is a modification of an existing event.

    :param int event_id: Primary key of the event to manage.
    """
    if not current_user.can_create_events():
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.index"))

    event = None
    if event_id is not None:
        event = db.session.get(Event, event_id)
        if event is None:
            flash("Événement inexistant", "error")
            return redirect(url_for("event.index"))
        if not event.has_edit_rights(current_user):
            flash("Accès restreint.", "error")
            return redirect(url_for("event.index"))

    return render_template(
        "event/editor.html",
        event_editor_props=event_editor_props("edit" if event else "new", event),
    )


@blueprint.route("/add", methods=["POST"])
@blueprint.route("/<int:event_id>/edit", methods=["POST"])
@valid_user(api=True)
@confidentiality_agreement(api=True)
@user_is("can_create_events", api=True)
def save_event(event_id=None):
    """Saves the draft of the event editor, creating or modifying an event.

    The body is multipart: a ``draft`` JSON part and an optional ``photo`` file.
    Nothing is saved if anything is refused.

    :param int event_id: Primary key of the modified event, None to create one.
    :return: ``{"url": ...}`` of the saved event, or ``{"errors": [...]}`` with
        the status 422.
    """
    event = Event() if event_id is None else db.session.get(Event, event_id)
    if event is None:
        abort(404)
    if not event.has_edit_rights(current_user):
        abort(403)

    current_status = event.status
    photo = request.files.get("photo")
    try:
        draft = json.loads(request.form["draft"])
        errors, messages = apply_draft(
            event, draft, photo if photo and photo.filename else None
        )
    except (InvalidDraft, KeyError, ValueError):
        db.session.rollback()
        current_app.logger.warning("Invalid event draft", exc_info=True)
        abort(400)

    if errors:
        db.session.rollback()
        return jsonify(errors=errors), 422

    is_cancelled = (
        current_status == EventStatus.Confirmed
        and event.status == EventStatus.Cancelled
    )
    waiting_list_notifications = []
    update_waiting_list(event, waiting_list_notifications)
    if is_cancelled:
        # Sanction status are rehabilitated
        _clear_sanctioned_registrations(event)
    db.session.commit()

    for message, category in messages:
        flash(message, category)
    for registration, removed_registrations in waiting_list_notifications:
        send_update_waiting_list_notification(registration, removed_registrations)

    if event_id is None:
        # This is a new event, send notification to supervisor
        # If status is Confirmed or Cancelled, always send notification
        # Draft events (Pending) send notification only if config is disabled (default)
        if (
            event.status != EventStatus.Pending
            or not Configuration.NEW_EVENT_NOTIFICATION_ON_CONFIRM
        ):
            send_new_event_notification(event)
    elif (
        current_status == EventStatus.Pending
        and event.status == EventStatus.Confirmed
        and Configuration.NEW_EVENT_NOTIFICATION_ON_CONFIRM
    ):
        # Status changed from draft to confirmed, send notification if configured
        send_new_event_notification(event)
    elif is_cancelled:
        send_cancelled_event_notification(current_user.full_name(), event)

    return jsonify(url=url_for("event.view_event", event_id=event.id))


@blueprint.route("/<int:event_id>/duplicate", methods=["GET"])
@valid_user()
@confidentiality_agreement()
def duplicate(event_id=None):
    """Event duplication.

    This page does not duplicates the event but opens the editor prefilled with
    another event data. The duplication happens when it is saved.

    :param int event_id: Primary key of the event to duplicate.
    """
    if not current_user.can_create_events():
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.index"))

    event = db.session.get(Event, event_id)

    if event is None:
        flash("Pas d'événement à dupliquer", "error")
        return redirect(url_for("event.index"))

    return render_template(
        "event/editor.html",
        event_editor_props=event_editor_props("duplicate", event),
    )


@blueprint.route("/<int:event_id>/self_register", methods=["POST"])
@valid_user()
def self_register(event_id):
    """Route for a user to subscribe to an event.

    :param int event_id: Primary key of the event to manage.
    """
    event: Event = Event.query.filter_by(id=event_id).first()

    # Prepare registration
    now = current_time()
    registration = Registration(
        user_id=current_user.id,
        status=RegistrationStatus.Active,
        level=RegistrationLevels.Normal,
        is_self=True,
        registration_time=now,
    )

    if not current_user.has_valid_phone_number():
        flash(Markup(get_bad_phone_message(current_user)), "error")
        return redirect(url_for("event.view_event", event_id=event_id))
    if not current_user.has_valid_phone_number(emergency=True):
        flash(Markup(get_bad_phone_message(current_user, emergency=True)), "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    # Check if user cannot directly subscribe
    if not event or not event.can_self_register(current_user, now):
        # Check if user cannot subscribe in waiting list either
        if not event or not event.can_self_register(current_user, now, True):
            flash("Vous ne pouvez pas vous inscrire vous-même.", "error")
            return redirect(url_for("event.view_event", event_id=event_id))

        # User subscribe to waiting_list
        registration.status = RegistrationStatus.Waiting
        try:
            event.add_registration_check_race_conditions(registration)
        except RuntimeError as err:
            flash(str(err), "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    if event.event_type.requires_activity:
        conflicts = current_user.registrations_during(event.start, event.end, event_id)
        if len(conflicts) > 0:
            conflict_text = [
                f" * [{c.event.title} ({c.status.display_name()})]"
                f"({url_for('event.view_event', event_id=c.event_id)})\n"
                for c in conflicts
            ]

            flash(
                "Vous allez participer une ou des activité(s) à cette date: \n"
                f" {''.join(conflict_text)}\n  Si vous ne participez pas à cette "
                "activité, vous pouvez demander à son encadrant de vous inscrire "
                'en "Refusé".',
                "error",
            )
            return redirect(url_for("event.view_event", event_id=event_id))

    if not event.requires_payment():
        # Free event
        try:
            event.add_registration_check_race_conditions(registration)
        except RuntimeError as err:
            flash(str(err), "error")

        return redirect(url_for("event.view_event", event_id=event_id))

    # Paid event
    if not payments_enabled():
        flash("Les paiements sont désactivés, inscription impossible.", "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    form = PaymentItemChoiceForm(event)
    if form.validate_on_submit():
        item_price = db.session.get(ItemPrice, form.item_price.data)
        if (
            item_price is None
            or item_price.item.event_id != event_id
            or not item_price.is_available_to_user(current_user)
            or not item_price.is_available_at_date(current_time().date())
        ):
            flash("Tarif invalide.", "error")
            return redirect(url_for("event.view_event", event_id=event_id))

        registration.status = RegistrationStatus.PaymentPending

        try:
            event.add_registration_check_race_conditions(registration)
        except RuntimeError as err:
            flash(str(err), "error")
            return redirect(url_for("event.view_event", event_id=event_id))

        payment = Payment(registration=registration, item_price=item_price)
        payment.terms_version = Configuration.PAYMENTS_TERMS_FILE

        db.session.add(payment)
        db.session.commit()

        # Goto to online payment page
        return redirect(url_for("payment.request_payment", payment_id=payment.id))

    # Form has not been submitted to terms not accepted, return to event page
    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>/select_payment_item", methods=["POST"])
@valid_user()
def select_payment_item(event_id):
    """Route for a user to select an item to pay for .

    :param int event_id: Primary key of the event .
    """
    event = Event.query.filter_by(id=event_id).first()
    if not event or not event.requires_payment():
        flash("Pas de paiement requis pour cet événement", "error")
        return redirect(url_for(".index"))
    if not payments_enabled():
        flash("Les paiements sont désactivés.", "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    is_leader = event.is_leader(current_user)
    registration = None

    if is_leader:
        if event.has_approved_or_unsettled_payments(current_user):
            flash("Vous avez déjà un paiement approuvé ou en cours", "error")
            return redirect(url_for("event.view_event", event_id=event_id))
    else:
        if not event.is_pending_payment(current_user):
            flash("Vous n'avez pas de paiement en attente", "error")
            return redirect(url_for("event.view_event", event_id=event_id))

        # Find associated registration which is pending payment but
        # with no currently unsettled payments
        for existing_registration in event.existing_registrations(current_user):
            if (
                existing_registration.is_pending_payment()
                and not existing_registration.unsettled_payments()
            ):
                registration = existing_registration
                break
        if not registration:
            flash("Vous n'avez pas de paiement en attente", "error")
            return redirect(url_for("event.view_event", event_id=event_id))

    form = PaymentItemChoiceForm(event)
    if form.validate_on_submit():
        item_price = db.session.get(ItemPrice, form.item_price.data)
        if (
            item_price is None
            or item_price.item.event_id != event_id
            or not item_price.is_available_to_user(current_user)
            or not item_price.is_available_at_date(current_time().date())
        ):
            flash("Tarif invalide.", "error")
            return redirect(url_for("event.view_event", event_id=event_id))

        payment = Payment(
            registration=registration, item_price=item_price, buyer=current_user
        )
        payment.terms_version = Configuration.PAYMENTS_TERMS_FILE

        db.session.add(payment)
        db.session.commit()

        # Goto to online payment page
        return redirect(url_for("payment.request_payment", payment_id=payment.id))

    # Form has not been submitted to terms not accepted, return to event page
    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>/register_user", methods=["POST"])
@valid_user()
def register_user(event_id):
    """Route to register a user.

    :param int event_id: Primary key of the event to manage.
    """
    event: Event = Event.query.filter_by(id=event_id).first()

    if not (event and event.has_edit_rights(current_user)):
        flash("Non autorisé", "error")
        return redirect(url_for("event.index"))

    form = RegistrationForm()
    if form.is_submitted():
        user = User.query.filter_by(id=form.user_id.data).first()

        # Check that user can be registered
        error = None
        if user is None:
            error = "Utilisateur non existant"
        elif event.is_leader(user):
            error = "L'utilisateur encadre la sortie"
        if error:
            flash(error, "error")
        else:
            payment_required = event.requires_payment()

            # Check for existing user registration and reuse if it exists
            try:
                registration = next(
                    r for r in event.registrations if r.user_id == user.id
                )

                if registration.status in (
                    RegistrationStatus.Waiting,
                    RegistrationStatus.Rejected,
                ):
                    # Reset registration time to restart grace period
                    registration.registration_time = current_time()

            except StopIteration:
                registration = Registration(
                    level=RegistrationLevels.Normal,
                    user=user,
                    is_self=False,
                    registration_time=current_time(),
                )

            if not user.check_license_valid_at_time(event.end):
                flash(
                    "La licence de l'utilisateur va expirer avant la fin de l'événement, son "
                    "inscription ne sera confirmée qu'après renouvellement"
                )

            if payment_required:
                if registration.status is None or not registration.status.is_valid():
                    flash(
                        f"La collective est payante: l'inscription de {user.full_name()} ne sera "
                        "définitive qu'après qu'il/elle aie payé en ligne, ou après saisie "
                        "manuelle des informations de paiement en bas de page."
                    )
                    registration.status = RegistrationStatus.PaymentPending
            else:
                registration.status = RegistrationStatus.Active

            if registration.event is None:
                try:
                    event.add_registration_check_race_conditions(
                        registration, allow_overbooking=True
                    )
                except DuplicateRegistrationError:
                    flash("Ce participant est déjà inscrit")
            else:
                db.session.add(registration)
                db.session.commit()

    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>/self_unregister", methods=["POST"])
@valid_user()
def self_unregister(event_id):
    """Route for a user to self unregister.

    :param int event_id: Primary key of the event to manage.
    """
    event = db.session.get(Event, event_id)

    query = Registration.query.filter_by(user=current_user)
    registration: Registration = query.filter_by(event=event).first()

    if not event.can_self_unregister(current_user, current_time()):
        flash("Désinscription impossible.", "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    was_holding_slot = registration.is_holding_slot()

    if registration.status == RegistrationStatus.Waiting:
        db.session.delete(registration)
    elif registration.is_in_late_unregistration_period():
        registration.status = RegistrationStatus.LateSelfUnregistered
        db.session.add(registration)
        if was_holding_slot and Configuration.ENABLE_SANCTIONS:
            current_user.increment_warning_badges(registration)
            send_late_unregistration_notification(event, current_user)
    else:
        registration.status = RegistrationStatus.SelfUnregistered
        db.session.add(registration)

    update_waiting_list(event)
    db.session.commit()

    # Send notification e-mail to leaders only if definitive subscription
    if was_holding_slot:
        reason = request.form.get("reason")
        send_unregister_notification(event, current_user, reason)

    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>/answer_questions", methods=["POST"])
@valid_user()
def answer_questions(event_id: int):
    """Route for answering the event questions

    :param int event_id: Primary key of the event .
    """
    event = db.session.get(Event, event_id)

    query = Registration.query.filter_by(user=current_user).filter_by(event=event)
    registration: Registration = query.first()

    if registration is None or (
        not registration.is_active()
        and registration.status != RegistrationStatus.Waiting
    ):
        flash(
            "Vous n'êtes pas inscrit ou en liste d'attente pour cet événement",
            "error",
        )
        return redirect(url_for("event.view_event", event_id=event_id))

    question_form = QuestionAnswersForm(event, current_user)

    if not question_form.validate_on_submit():
        # Validation is done client side, if we get here the request has been altered;
        # no need to try and restore used data or display relevant errors
        flash("Données invalides", "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    for question, question_field in zip(
        question_form.questions, question_form.question_fields
    ):
        answer = QuestionAnswer(
            user_id=current_user.id,
            question_id=question.id,
            value=question_form.get_value(question, question_field.data),
        )
        db.session.add(answer)

    if question_form.questions:
        db.session.commit()
        flash(
            "Merci d'avoir répondu aux questions, vos réponses ont été prises en compte"
        )

    return redirect(url_for("event.view_event", event_id=event_id))


@blueprint.route("/<int:event_id>/whatsapp_link", methods=["POST"])
@valid_user()
@confidentiality_agreement()
def update_whatsapp_link(event_id):
    """Route for a leader to set or remove the invite link of the event WhatsApp group.

    :param int event_id: Primary key of the event.
    """
    event = db.session.get(Event, event_id)
    if event is None:
        flash("Événement inexistant", "error")
        return redirect(url_for("event.index"))

    if not Configuration.WHATSAPP_GROUPS_ENABLED or not event.has_edit_rights(
        current_user
    ):
        flash("Non autorisé", "error")
        return redirect(url_for("event.index"))

    event_url = url_for(
        "event.view_event",
        event_id=event.id,
        name=slugify(event.title),
        _anchor="whatsapp-group",
    )

    form = WhatsappLinkForm()
    if not form.is_submitted():
        return redirect(event_url)
    form.validate()
    errors = dict(form.errors)
    if form.remove.data:
        # Removing the link must not depend on what is typed in the field
        errors.pop("whatsapp_invite_link", None)
    if errors:
        for field_errors in errors.values():
            for error in field_errors:
                flash(error, "error")
        return redirect(event_url)

    if form.remove.data or not form.whatsapp_invite_link.data:
        if event.whatsapp_invite_link is None:
            flash("Aucun lien de groupe WhatsApp à enregistrer.", "warning")
            return redirect(event_url)
        event.whatsapp_invite_link = None
        flash("Le lien du groupe WhatsApp a été retiré.", "success")
    else:
        event.whatsapp_invite_link = form.whatsapp_invite_link.data
        flash(
            "Le lien du groupe WhatsApp a été enregistré ; "
            "il est visible des participants.",
            "success",
        )
    db.session.add(event)
    db.session.commit()

    return redirect(event_url)


@blueprint.route("/registrations/<reg_id>/level/<int:reg_level>", methods=["POST"])
@valid_user()
def change_registration_level(reg_id, reg_level):
    """Route for a leader to change the registration level of an attendee

    :param int reg_id: Primary key of the registration.
    :param reg_level: Desired registration level.
    :type reg_level: :py:class:`collectives.model.registration.RegistrationLevels`
    """
    registration = Registration.query.filter_by(id=reg_id).first()
    if registration is None:
        flash("Inscription inexistante", "error")
        return redirect(url_for("event.index"))

    if not registration.event.has_edit_rights(current_user):
        flash("Non autorisé", "error")
        return redirect(url_for("event.index"))

    try:
        level = RegistrationLevels(reg_level)
    except ValueError:
        flash("Données incorrectes", "error")
        return redirect(url_for("event.index"))

    if level == RegistrationLevels.CoLeader:
        if not registration.event.can_be_coleader(registration.user):
            flash(
                "L'utilisateur n'est pas encadrant en formation. Merci de vous rapprocher du "
                "responsable d'activité",
                "error",
            )
            return redirect(url_for("event.view_event", event_id=registration.event.id))

    registration.level = reg_level
    db.session.add(registration)
    db.session.commit()

    return redirect(url_for("event.view_event", event_id=registration.event_id))


@blueprint.route("/registrations/<reg_id>/delete", methods=["POST"])
@valid_user()
def delete_registration(reg_id):
    """Route for a leader to delete a user participation.

    It technically deletes the registration record in the database.

    :param int reg_id: Primary key of the registration.
    """
    registration = Registration.query.filter_by(id=reg_id).first()
    if registration is None:
        flash("Inscription inexistante", "error")
        return redirect(url_for("event.index"))

    if not registration.event.has_edit_rights(current_user):
        flash("Non autorisé", "error")
        return redirect(url_for("event.index"))

    db.session.delete(registration)
    db.session.commit()
    return redirect(url_for("event.view_event", event_id=registration.event_id))


@blueprint.route("/<int:event_id>/delete", methods=["POST"])
@valid_user()
def delete_event(event_id):
    """Route to completely delete an event.

    :param int event_id: Primary key of the event to delete.
    """
    event = db.session.get(Event, event_id)

    if not (event and event.has_delete_rights(current_user)):
        flash("Non autorisé", "error")
        return redirect(url_for("event.index"))

    if event.has_payments():
        flash(
            "Impossible de supprimer l'événement car des paiements y sont associés",
            "error",
        )
        return redirect(url_for("event.index"))

    # Check if there are restrictions that depend on this event
    if GroupEventCondition.query.filter_by(event_id=event.id).first() is not None:
        flash(
            "Impossible de supprimer l'événement car des restrictions d'inscription y sont associées",
            "error",
        )
        return redirect(url_for("event.index"))

    # Delete activities and leaders, other relationships
    # are set to cascade delete
    event.leaders.clear()
    event.activity_types.clear()

    _clear_sanctioned_registrations(event)

    # Delete event itself
    db.session.delete(event)
    db.session.commit()

    # For now don't delete photo... there might
    # be other events using it

    flash("Événement supprimé", "success")
    return redirect(url_for("event.index"))


@blueprint.route("/<int:event_id>/attendance", methods=["POST"])
@valid_user()
@confidentiality_agreement()
def update_attendance(event_id):
    """Route to update attendance list.

    :param int event_id: Primary key of the event to update.
    """
    event = db.session.get(Event, event_id)

    if event is None:
        raise builtins.Exception("Unknown Event")

    if not event.has_edit_rights(current_user):
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.index"))

    for registration in event.registrations:
        field_name = f"reg_{registration.id}"
        if field_name in request.form:
            try:
                value = request.form.get(field_name, type=int)
                new_status = RegistrationStatus(value)
            except ValueError:
                continue

            if new_status == registration.status:
                continue

            if new_status not in registration.valid_transitions():
                flash(
                    f"Transition impossible de {registration.status.display_name()} vers "
                    f"{new_status.display_name} pour {registration.user.full_name()}.",
                    "warning",
                )
                continue

            if new_status == RegistrationStatus.ToBeDeleted:
                db.session.delete(registration)
                continue

            previous_status = registration.status
            registration.status = new_status
            if registration.is_holding_slot() and previous_status in (
                RegistrationStatus.Waiting,
                RegistrationStatus.Rejected,
            ):
                if previous_status == RegistrationStatus.Waiting:
                    send_update_waiting_list_notification(
                        registration, deleted_registrations=[]
                    )

                # Reset registration time to restart grace period
                registration.registration_time = current_time()

            db.session.add(registration)

            if registration.status == RegistrationStatus.Rejected:
                # Send notification e-mail to user
                send_reject_subscription_notification(
                    current_user.full_name(),
                    registration.event,
                    registration.user.mail,
                    reason=request.form.get("rejection-reason"),
                )

            if Configuration.ENABLE_SANCTIONS and event.event_type.requires_activity:
                sanctioned_statuses = RegistrationStatus.sanctioned_statuses()
                if registration.status in sanctioned_statuses:
                    # If a user is absent and it is unjustified,
                    # assign warning badges according to late unsubscription logic
                    registration.user.increment_warning_badges(registration)
                    send_late_unregistration_notification(event, registration.user)
                elif previous_status in sanctioned_statuses:
                    # If a user is absent and is getting cleared by a leader,
                    # remove warning badges for this registration. There may be several.
                    registration.user.remove_warning_badges(registration)

    update_waiting_list(event)
    db.session.commit()

    return redirect(
        url_for("event.view_event", event_id=event_id, **request.args)
        + "#attendancelistform"
    )


@blueprint.route("/<int:event_id>/preview")
def preview(event_id):
    """Route to let social media preview a collective

    :param int event_id: Primary key of the event to update.
    """
    if not is_crawler():
        return redirect(url_for("event.view_event", event_id=event_id))

    event = db.session.get(Event, event_id)
    if event is None:
        abort(404)
    if event.status == EventStatus.Pending:
        abort(404)
    if event.visibility == EventVisibility.Activity:
        abort(404)

    min_date = current_time() - timedelta(days=Configuration.MAX_HISTORY_FOR_ANONYMOUS)
    if event.end < min_date:
        abort(404)

    url = url_for("event.view_event", event_id=event.id, name=slugify(event.title))
    return render_template(
        "event/preview.html", event=event, url=url, now=current_time()
    )


@blueprint.route("/<int:event_id>/qr_attendance")
@valid_user()
def qr_attendance(event_id):
    """Route to display QR code scanner for marking attendance.

    :param int event_id: Primary key of the event.
    """
    event = db.session.get(Event, event_id)

    if event is None:
        flash("Événement introuvable.", "error")
        return redirect(url_for("event.index"))

    if not event.has_edit_rights(current_user):
        flash("Accès restreint, rôle insuffisant.", "error")
        return redirect(url_for("event.view_event", event_id=event_id))

    return render_template("event/qr_attendance.html", event=event)


@blueprint.route("/<int:event_id>/qr_attendance/mark_present", methods=["POST"])
@valid_user()
def qr_mark_present(event_id):
    """Route to mark a user as present via QR code scan.

    :param int event_id: Primary key of the event.
    """

    event = db.session.get(Event, event_id)

    if event is None:
        return jsonify({"success": False, "error": "Événement introuvable."}), 404

    if not event.has_edit_rights(current_user):
        return jsonify({"success": False, "error": "Accès restreint."}), 403

    # Get license from request
    qr_data = request.json.get("qr_data", "")

    # Extract license number (12 digits) from QR data, starting at character 7 (index 6)
    # Format: "0000T1740020180258202604    DUPONT ROGER"
    license_number = qr_data[6:18]
    if not license_number.isdigit() or len(license_number) != 12:
        return jsonify({"success": False, "error": "QR code invalide."}), 400

    # Find user by license
    user = db.session.query(User).filter(User.license == license_number).first()

    if not user:
        return jsonify(
            {
                "success": False,
                "error": f"Aucun utilisateur trouvé avec la licence {license_number}.",
            }
        ), 404

    # Check if user is registered for this event
    registration = next((r for r in event.registrations if r.user_id == user.id), None)

    # Check if registration is valid (Active, PaymentPending, or Waiting)
    error = None
    if not registration:
        error = f"{user.full_name()} n'est pas inscrit à cet événement."
    elif registration.status == RegistrationStatus.PaymentPending:
        error = f"Le paiement de l'inscription de {user.full_name()} est en attente."
    elif registration.status == RegistrationStatus.Waiting:
        error = f"{user.full_name()} est en liste d'attente pour cet événement."
    elif registration.status == RegistrationStatus.Present:
        error = f"{user.full_name()} est déjà marqué présent."
    elif user.license_expiry_date and user.license_expiry_date < event.end.date():
        error = f"La licence de {user.full_name()} a expiré."
    elif not user.is_active:
        error = f"Le compte de {user.full_name()} n'est pas actif."
    elif registration.status != RegistrationStatus.Active:
        error = f"L'inscription de {user.full_name()} n'est pas valide (statut: {registration.status.display_name()})."

    if error:
        return jsonify({"success": False, "error": error}), 400

    # Mark as present
    registration.status = RegistrationStatus.Present
    db.session.add(registration)
    db.session.commit()

    return jsonify(
        {
            "success": True,
            "message": f"{user.full_name()} marqué présent.",
            "user": {
                "name": user.full_name(),
                "license": user.license,
            },
        }
    )


def update_waiting_list(
    event: Event, notifications: list | None = None
) -> List[Registration]:
    """Update the attendance list of an event of waiting registrations

    If a waiting registration has a free slot to become active, and online
    registration is still authorized, its status will be changed. Function
    will returns the modified registrations.
    If the user is in the waiting list of other events at the same time,
    those registrations will be deleted.

    This function will do the db.session.add() but not the commit.
    Ensure you have a db.session.commit() after the function call.

    This function will also send update email to the users.

    :param event: Event to update
    :param notifications: If given, no email is sent: the arguments of
        :py:func:`send_update_waiting_list_notification` are appended to it, for
        the caller to send the emails after its commit.
    :returns: The list of registrations that will become active if one or more slots are free.
    """
    registrations = []

    # If registrations are not open, nothing happen
    if not event.is_registration_open_at_time(current_time()):
        return registrations

    for waiting_registration in event.waiting_registrations():
        if not event.has_free_online_slots():
            break

        if (
            event.event_type.requires_activity
            and waiting_registration.user.registrations_during(
                event.start, event.end, event.id
            )
        ):
            # Conflicts, skip registration
            continue

        if event.requires_payment():
            if not event.exist_available_prices_to_user(waiting_registration.user):
                # Cannot pay, skip registration
                continue
            waiting_registration.status = RegistrationStatus.PaymentPending
        else:
            waiting_registration.status = RegistrationStatus.Active

        if event.event_type.requires_activity:
            other_registrations = waiting_registration.user.registrations_during(
                event.start, event.end, event.id, include_waiting=True
            )
            removed_waiting_registrations = [
                reg
                for reg in other_registrations
                if reg.status == RegistrationStatus.Waiting
            ]
        else:
            removed_waiting_registrations = []

        if notifications is None:
            send_update_waiting_list_notification(
                waiting_registration, removed_waiting_registrations
            )
        else:
            notifications.append((waiting_registration, removed_waiting_registrations))

        # Reset registration time to restart grace period
        waiting_registration.registration_time = current_time()

        db.session.add(waiting_registration)
        registrations.append(waiting_registration)

        # Remove the user from other waiting lists
        for other_reg in removed_waiting_registrations:
            db.session.delete(other_reg)

    return registrations


def _clear_sanctioned_registrations(event: Event):
    """Find users registered wih UnjustifiedAbsentee or LateUnregistration status
    and delete the warning badges associated to their registration"""
    badges_to_delete = (
        db.session.query(Badge)
        .join(Registration)
        .filter(
            Registration.event_id == event.id,
            Registration.status.in_(RegistrationStatus.sanctioned_statuses()),
        )
    ).all()

    for badge in badges_to_delete:
        db.session.delete(badge)
