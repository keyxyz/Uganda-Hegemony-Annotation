"""Admin reporting (annotation list, CSV exports, dashboard) and the public examples."""

from datetime import datetime
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from security import Admin
from services import reports

router = APIRouter(prefix="/api", tags=["reports"])


def _filters(  # query-string filters shared by the list and the CSV export
    region_id: Optional[int] = None,
    prompt_id: Optional[int] = None,
    annotator: str = "",
    status: str = "",
    onboarded: Literal["", "only"] = "",
    incomplete: Literal["", "show"] = "",
    sort: str = "date_desc",
) -> dict:
    return {
        "region_id": region_id,
        "prompt_id": prompt_id,
        "annotator": annotator.strip(),
        "status": status,
        "onboarded_only": onboarded == "only",
        "include_incomplete": incomplete == "show",
        "sort": sort,
    }


def _csv_response(text: str, name: str) -> Response:
    return Response(text, media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'})


Filters = Annotated[dict, Depends(_filters)]


@router.get("/admin/annotations")
def list_annotations(
    _: Admin,
    filters: Filters,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=10, le=500)] = 50,
):
    return reports.list_annotations(filters, page, page_size)


@router.get("/admin/annotations.csv")
def annotations_csv(_: Admin, filters: Filters):
    return _csv_response(reports.annotations_csv(filters), f"annotations_{datetime.now():%Y%m%d_%H%M%S}.csv")


@router.get("/admin/peer-reviews.csv")
def peer_reviews_csv(_: Admin):
    return _csv_response(reports.peer_reviews_csv(), "peer_reviews.csv")


@router.get("/admin/stats")
def stats(_: Admin):
    return reports.stats()


@router.get("/examples")
def examples():
    return {"items": reports.examples()}
