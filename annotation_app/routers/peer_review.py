"""Peer review: the reviewer's queue and form, and the admin's groups and assignments."""

from fastapi import APIRouter

from schemas import AssignmentGenerate, PeerReviewGroupUpdate, PeerReviewSubmit
from security import Admin, User
from services import peer_review

router = APIRouter(prefix="/api", tags=["peer review"])


@router.get("/peer-review")
def queue(user: User):
    return {"items": peer_review.queue(user)}


@router.get("/peer-review/{annotation_id}")
def get_review(annotation_id: str, user: User):
    return peer_review.get(annotation_id, user)


@router.post("/peer-review/{annotation_id}", status_code=201)
def submit_review(annotation_id: str, body: PeerReviewSubmit, user: User):
    peer_review.submit(annotation_id, user, body.answers)
    return {"ok": True}


@router.get("/admin/peer-review/groups")
def groups(_: Admin):
    return {"items": peer_review.groups()}


@router.put("/admin/peer-review/groups/{region_id}")
def save_group(region_id: int, body: PeerReviewGroupUpdate, _: Admin):
    peer_review.save_group(region_id, [m.model_dump() for m in body.members])
    return {"ok": True}


@router.post("/admin/peer-review/groups/{region_id}/assignments")
def generate_assignments(region_id: int, body: AssignmentGenerate, _: Admin):
    return peer_review.generate_assignments(region_id, body.seed)
