"""Prompt queue (annotators) and prompt bank management (admins)."""

from fastapi import APIRouter

from schemas import PromptBatch, PromptUpdate
from security import Admin, User
from services import prompts

router = APIRouter(prefix="/api", tags=["prompts"])


@router.get("/prompts")
def queue(user: User):
    return {"items": prompts.queue(user["id"])}


@router.get("/admin/prompts")
def list_prompts(_: Admin):
    return {"items": prompts.list_admin()}


@router.post("/admin/prompts", status_code=201)
def create_prompts(body: PromptBatch, admin: Admin):
    return {"created": prompts.create([p.model_dump() for p in body.items], admin["id"])}


@router.patch("/admin/prompts/{prompt_id}")
def update_prompt(prompt_id: int, body: PromptUpdate, _: Admin):
    prompts.update(prompt_id, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.delete("/admin/prompts/{prompt_id}")
def delete_prompt(prompt_id: int, _: Admin):
    prompts.delete(prompt_id)
    return {"ok": True}
