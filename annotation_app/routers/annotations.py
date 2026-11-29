"""Annotating: create from a prompt, edit, generate model outputs, tag them. Plus expert review."""

from fastapi import APIRouter

from schemas import AnnotationCreate, AnnotationUpdate, ExpertReview, IdList, Kind, OutputUpdate
from security import Admin, User
from services import annotations

router = APIRouter(prefix="/api", tags=["annotations"])


@router.get("/annotations")
def my_annotations(user: User):
    items = annotations.list_for_annotator(user["id"])
    for item in items:
        item["editable"] = annotations.is_editable(item, user)
    return {"items": items}


@router.post("/annotations", status_code=201)
def create_annotation(body: AnnotationCreate, user: User):
    annotation_id = annotations.create(user, body.prompt_id, body.region_id)
    return {"annotation": annotations.get_for(annotation_id, user)}


@router.get("/annotations/{annotation_id}")
def get_annotation(annotation_id: str, user: User):
    return {"annotation": annotations.get_for(annotation_id, user)}


@router.patch("/annotations/{annotation_id}")
def update_annotation(annotation_id: str, body: AnnotationUpdate, user: User):
    annotations.update(annotation_id, user, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.patch("/annotations/{annotation_id}/outputs/{model_key}/{kind}")
def update_output(annotation_id: str, model_key: str, kind: Kind, body: OutputUpdate, user: User):
    annotations.update_output(annotation_id, model_key, kind, user, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.post("/annotations/{annotation_id}/outputs/{model_key}/{kind}/generate")
def generate(annotation_id: str, model_key: str, kind: Kind, user: User):
    return annotations.generate(annotation_id, model_key, kind, user)


@router.put("/admin/annotations/{annotation_id}/review")
def expert_review(annotation_id: str, body: ExpertReview, admin: Admin):
    annotations.review(annotation_id, admin, body.status, body.comment)
    return {"ok": True}


@router.post("/admin/annotations/delete")
def delete_annotations(body: IdList, _: Admin):
    return {"deleted": annotations.delete_many(body.ids)}
