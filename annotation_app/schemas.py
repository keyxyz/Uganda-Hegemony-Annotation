"""Request bodies. PATCH bodies use `model_dump(exclude_unset=True)`, so omitted fields are untouched."""

from typing import Literal, Optional

from pydantic import BaseModel, Field

Kind = Literal["base", "identity"]
Status = Literal["pending", "accepted", "needs_changes", "rejected"]
Role = Literal["admin", "annotator"]


# ---- session / account
class Login(BaseModel):
    username: str
    password: str


class PasswordChange(BaseModel):
    current_password: str
    new_password: str


class ProfileUpdate(BaseModel):
    profile: dict[str, str]


# ---- users (admin)
class UserCreate(BaseModel):
    username: str
    password: str
    role: Role = "annotator"
    region_id: Optional[int] = None
    onboarded: bool = True


class UserUpdate(BaseModel):
    role: Optional[Role] = None
    region_id: Optional[int] = None
    onboarded: Optional[bool] = None
    active: Optional[bool] = None
    password: Optional[str] = None


# ---- configuration (admin)
class RegionCreate(BaseModel):
    name: str


class RegionUpdate(BaseModel):
    name: Optional[str] = None
    active: Optional[bool] = None
    sort_order: Optional[int] = None


class ModelCreate(BaseModel):
    label: str
    key: Optional[str] = None
    provider_model: str
    params: dict = Field(default_factory=dict)


class ModelUpdate(BaseModel):
    label: Optional[str] = None
    provider_model: Optional[str] = None
    params: Optional[dict] = None
    active: Optional[bool] = None
    sort_order: Optional[int] = None


class AxisCreate(BaseModel):
    label: str
    key: Optional[str] = None
    description: str = ""
    look_for: list[str] = Field(default_factory=list)
    example: str = ""


class AxisUpdate(BaseModel):
    label: Optional[str] = None
    description: Optional[str] = None
    look_for: Optional[list[str]] = None
    example: Optional[str] = None
    active: Optional[bool] = None
    sort_order: Optional[int] = None


class Mechanism(BaseModel):
    name: str
    description: str = ""


class MechanismList(BaseModel):
    items: list[Mechanism]


class FrameworkImport(BaseModel):
    axes: list[AxisCreate] = Field(default_factory=list)
    mechanisms: Optional[list[Mechanism]] = None


class ProfileField(BaseModel):
    label: str
    key: Optional[str] = None
    options: list[str] = Field(default_factory=list)


class SettingsUpdate(BaseModel):
    system_prompt: Optional[str] = None
    ground_truth_min_words: Optional[int] = Field(default=None, ge=0)
    ground_truth_max_words: Optional[int] = Field(default=None, ge=0)
    profile_fields: Optional[list[ProfileField]] = None
    example_annotation_ids: Optional[list[str]] = None


class PeerReviewMember(BaseModel):
    user_id: int
    quota: int = Field(ge=0)


class PeerReviewGroupUpdate(BaseModel):
    members: list[PeerReviewMember]


class AssignmentGenerate(BaseModel):
    seed: Optional[str] = None


# ---- prompts
class PromptCreate(BaseModel):
    base_prompt: str
    identity_prompt: str
    notes: str = ""
    max_annotations: Optional[int] = Field(default=None, ge=1)


class PromptBatch(BaseModel):
    items: list[PromptCreate]


class PromptUpdate(BaseModel):
    base_prompt: Optional[str] = None
    identity_prompt: Optional[str] = None
    notes: Optional[str] = None
    max_annotations: Optional[int] = Field(default=None, ge=1)
    active: Optional[bool] = None


# ---- annotations
class AnnotationCreate(BaseModel):
    prompt_id: int
    region_id: Optional[int] = None  # only for admins without a region


class AnnotationUpdate(BaseModel):
    ground_truth: Optional[str] = None
    references: Optional[str] = None
    feedback_addressed: Optional[bool] = None


class Tag(BaseModel):
    axis: str
    reason: str = ""


class OutputUpdate(BaseModel):
    hallucination: Optional[bool] = None
    tags: Optional[list[Tag]] = None  # replaces the output's tags


class ExpertReview(BaseModel):
    status: Status
    comment: str = ""


class IdList(BaseModel):
    ids: list[str]


# ---- peer review
class PeerReviewSubmit(BaseModel):
    answers: dict[str, str]
