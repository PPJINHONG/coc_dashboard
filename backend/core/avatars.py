"""Attach only the avatars of people shown on the current page."""

from django.contrib.auth import get_user_model
from django.core.signing import Signer
from django.db.models import Q

from .roles import can_write, display_name

icon_signer = Signer(salt="workspace-profile-icon")


def icon_value(avatar, viewer):
    if avatar.preset:
        return avatar.preset
    signature = icon_signer.signature(f"{viewer.pk}:{avatar.value}")
    return f"{avatar.value}&icon={signature}"


def with_avatars(request, rows, data, *, author_key="author_id"):
    if not data or not can_write(request.user):
        return data
    people = []
    ids, names = set(), set()
    for row, item in zip(rows, data, strict=True):
        author = getattr(row, author_key, None)
        if author:
            ids.add(author)
            people.append((item, "author_avatar", author))
        else:
            name = item.get("author_name") or item.get("author")
            if name:
                names.add(name)
                people.append((item, "author_avatar", name))
        for field, key in (("requester", "requester_avatar"), ("assignee_name", "assignee_avatar")):
            if name := item.get(field):
                names.add(name)
                people.append((item, key, name))

    # Names in free-text fields can be teams or ambiguous. Only use an exact, unique match.
    users = get_user_model().objects.filter(
        Q(pk__in=ids) | Q(first_name__in=names) | Q(username__in=names), is_active=True,
    ).select_related("avatar").only("id", "first_name", "last_name", "username", "avatar__preset", "avatar__updated_at")
    matches = {}
    for user in users:
        avatar = getattr(user, "avatar", None)
        value = icon_value(avatar, request.user) if avatar else None
        matches[user.pk] = value
        for name in {display_name(user), user.username} & names:
            matches[name] = None if name in matches else value
    for item, key, person in people:
        if value := matches.get(person):
            item[key] = value
    return data
