"""User management (admins)."""

from fastapi import APIRouter

from schemas import UserCreate, UserUpdate
from security import Admin
from services import users

router = APIRouter(prefix="/api/admin/users", tags=["users"])


@router.get("")
def list_users(_: Admin):
    return {"items": users.list_all()}


@router.post("", status_code=201)
def create_user(body: UserCreate, admin: Admin):
    return {"user": users.create(body.model_dump(), admin["id"])}


@router.patch("/{user_id}")
def update_user(user_id: int, body: UserUpdate, admin: Admin):
    return {"user": users.update(user_id, body.model_dump(exclude_unset=True), admin["id"])}


@router.delete("/{user_id}")
def delete_user(user_id: int, admin: Admin):
    users.delete(user_id, admin["id"])
    return {"ok": True}
