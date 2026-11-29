"""Log in / out, the current user, and the user's own password and profile."""

from fastapi import APIRouter, Request

from errors import ApiError
from schemas import Login, PasswordChange, ProfileUpdate
from security import OptionalUser, SignedInUser
from services import users

router = APIRouter(prefix="/api", tags=["session"])


@router.get("/auth/me")
def me(user: OptionalUser):
    return {"user": user}


@router.post("/auth/login")
def login(body: Login, request: Request):
    user = users.authenticate(body.username, body.password)
    if not user:
        raise ApiError(401, "Incorrect username or password.")
    request.session.clear()
    request.session["user_id"] = user["id"]
    return {"user": user}


@router.post("/auth/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


@router.put("/me/password")
def change_password(body: PasswordChange, user: SignedInUser):
    return {"user": users.change_own_password(user["id"], body.current_password, body.new_password)}


@router.put("/me/profile")
def save_profile(body: ProfileUpdate, user: SignedInUser):
    return {"user": users.save_profile(user["id"], body.profile)}
