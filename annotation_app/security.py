"""Session-based auth dependencies. The session cookie stores only the user id."""

from typing import Annotated

from fastapi import Depends, Request

from errors import ApiError, forbidden
from services import users


def optional_user(request: Request) -> dict | None:
    user_id = request.session.get("user_id")
    if user_id is None:
        return None
    user = users.get(user_id)
    if not user or not user["active"]:
        request.session.clear()
        return None
    return user


def signed_in_user(user: Annotated[dict | None, Depends(optional_user)]) -> dict:
    """Signed in, onboarding may still be pending (password change / profile)."""
    if not user:
        raise ApiError(401, "Please log in.")
    return user


def onboarded_user(user: Annotated[dict, Depends(signed_in_user)]) -> dict:
    if not user["onboarding_done"]:
        raise forbidden("Please finish setting up your account first.")
    return user


def admin_user(user: Annotated[dict, Depends(onboarded_user)]) -> dict:
    if user["role"] != "admin":
        raise forbidden("Admins only.")
    return user


OptionalUser = Annotated[dict | None, Depends(optional_user)]
SignedInUser = Annotated[dict, Depends(signed_in_user)]
User = Annotated[dict, Depends(onboarded_user)]
Admin = Annotated[dict, Depends(admin_user)]
