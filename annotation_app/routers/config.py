"""Study configuration: the public read endpoint, and the admin pages that edit it."""

from fastapi import APIRouter

from schemas import (
    AxisCreate,
    AxisUpdate,
    FrameworkImport,
    MechanismList,
    ModelCreate,
    ModelUpdate,
    RegionCreate,
    RegionUpdate,
    SettingsUpdate,
)
from security import Admin
from services import catalog

router = APIRouter(prefix="/api", tags=["config"])


@router.get("/config")
def public_config():
    """Everything the frontend needs to render forms. Models are listed without their
    provider ids, so annotators stay blind to which model is which."""
    s = catalog.settings()
    return {
        "regions": [{"id": r["id"], "name": r["name"]} for r in catalog.regions(active_only=True)],
        "axes": [
            {k: a[k] for k in ("key", "label", "description", "look_for", "example", "active")}
            for a in catalog.axes()
        ],
        "mechanisms": [{"name": m["name"], "description": m["description"]} for m in catalog.mechanisms()],
        "models": [{"key": m["key"], "label": m["label"], "active": m["active"]} for m in catalog.models()],
        "profile_fields": s["profile_fields"],
        "ground_truth_words": {"min": s["ground_truth_min_words"], "max": s["ground_truth_max_words"]},
    }


# ---- regions
@router.get("/admin/regions")
def list_regions(_: Admin):
    return {"items": [{**r, **catalog.region_usage(r["id"])} for r in catalog.regions()]}


@router.post("/admin/regions", status_code=201)
def create_region(body: RegionCreate, _: Admin):
    catalog.create_region(body.name)
    return {"ok": True}


@router.patch("/admin/regions/{region_id}")
def update_region(region_id: int, body: RegionUpdate, _: Admin):
    catalog.update_region(region_id, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.delete("/admin/regions/{region_id}")
def delete_region(region_id: int, _: Admin):
    catalog.delete_region(region_id)
    return {"ok": True}


# ---- models
@router.get("/admin/models")
def list_models(_: Admin):
    return {"items": [{**m, "used": catalog.model_used(m["id"])} for m in catalog.models()]}


@router.post("/admin/models", status_code=201)
def create_model(body: ModelCreate, _: Admin):
    catalog.create_model(body.model_dump())
    return {"ok": True}


@router.patch("/admin/models/{key}")
def update_model(key: str, body: ModelUpdate, _: Admin):
    catalog.update_model(key, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.delete("/admin/models/{key}")
def delete_model(key: str, _: Admin):
    catalog.delete_model(key)
    return {"ok": True}


# ---- axes & mechanisms
@router.get("/admin/axes")
def list_axes(_: Admin):
    used = catalog.tagged_axis_ids()
    return {
        "items": [{**a, "used": a["id"] in used} for a in catalog.axes()],
        "mechanisms": catalog.mechanisms(),
    }


@router.post("/admin/axes", status_code=201)
def create_axis(body: AxisCreate, _: Admin):
    catalog.create_axis(body.model_dump())
    return {"ok": True}


@router.patch("/admin/axes/{key}")
def update_axis(key: str, body: AxisUpdate, _: Admin):
    catalog.update_axis(key, body.model_dump(exclude_unset=True))
    return {"ok": True}


@router.delete("/admin/axes/{key}")
def delete_axis(key: str, _: Admin):
    catalog.delete_axis(key)
    return {"ok": True}


@router.put("/admin/mechanisms")
def replace_mechanisms(body: MechanismList, _: Admin):
    catalog.replace_mechanisms([m.model_dump() for m in body.items])
    return {"items": catalog.mechanisms()}


@router.post("/admin/framework/import")
def import_framework(body: FrameworkImport, _: Admin):
    mechanisms = None if body.mechanisms is None else [m.model_dump() for m in body.mechanisms]
    return catalog.import_framework([a.model_dump() for a in body.axes], mechanisms)


# ---- settings
@router.get("/admin/settings")
def get_settings(_: Admin):
    return {"settings": catalog.settings()}


@router.put("/admin/settings")
def update_settings(body: SettingsUpdate, admin: Admin):
    data = body.model_dump(exclude_unset=True)
    return {"settings": catalog.update_settings(data, admin["id"])}
