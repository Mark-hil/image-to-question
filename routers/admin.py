import csv
import hashlib
import io
import logging
import os
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from config import settings
from database import get_db
from models.user import User
from models.quiz import Quiz, QuizQuestion
from models.question import Question
from models.tenant import Tenant, APIKey
from models.audit_log import AdminAuditLog
from utils.auth import get_current_admin_user, hash_password
from utils.file import cleanup_expired_uploads

logger = logging.getLogger(__name__)

router = APIRouter()

VALID_USER_TIERS = {"free", "pro", "team", "institution", "admin"}
VALID_TENANT_TIERS = {"starter", "growth", "enterprise", "free"}


class AdminCreateUserRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=6)
    full_name: Optional[str] = None
    tier: str = "free"
    is_admin: bool = False


class AdminUpdateUserRequest(BaseModel):
    full_name: Optional[str] = None
    tier: Optional[str] = None
    is_admin: Optional[bool] = None
    is_active: Optional[bool] = None
    new_password: Optional[str] = None
    reset_quota: Optional[bool] = None
    monthly_generations_used: Optional[int] = Field(None, ge=0)
    monthly_questions_generated: Optional[int] = Field(None, ge=0)


class AdminUpdateTenantRequest(BaseModel):
    name: Optional[str] = None
    tier: Optional[str] = None
    monthly_quota: Optional[int] = Field(None, ge=0)
    is_active: Optional[bool] = None


class AdminCreateApiKeyRequest(BaseModel):
    name: str = "Admin Issued Key"
    rate_limit_rpm: int = Field(60, ge=1, le=10000)


class AdminUpdateApiKeyRequest(BaseModel):
    name: Optional[str] = None
    rate_limit_rpm: Optional[int] = Field(None, ge=1, le=10000)
    is_active: Optional[bool] = None


async def record_audit_log(
    db: AsyncSession,
    admin: User,
    action: str,
    target_type: str,
    target_id: Optional[str],
    summary: str,
    details: Optional[Dict[str, Any]] = None,
) -> AdminAuditLog:
    """Create and persist an immutable AdminAuditLog entry."""
    entry = AdminAuditLog(
        admin_id=admin.id,
        admin_email=admin.email,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else None,
        summary=summary,
        details=details or {},
    )
    db.add(entry)
    return entry


# ============================================================================
# 1. EXECUTIVE ANALYTICS & PEDAGOGICAL TELEMETRY
# ============================================================================

@router.get("/stats", status_code=status.HTTP_200_OK)
async def get_admin_stats(
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Retrieve executive analytics, MRR estimates, growth metrics, and pedagogical distributions."""
    now = datetime.now(timezone.utc)
    seven_days_ago = now - timedelta(days=7)
    thirty_days_ago = now - timedelta(days=30)

    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0
    active_users = (
        await db.execute(select(func.count(User.id)).where(User.is_active == True))
    ).scalar() or 0
    admin_users = (
        await db.execute(
            select(func.count(User.id)).where(
                (User.is_admin == True) | (func.lower(User.tier) == "admin")
            )
        )
    ).scalar() or 0

    new_users_7d = (
        await db.execute(select(func.count(User.id)).where(User.created_at >= seven_days_ago))
    ).scalar() or 0
    new_users_30d = (
        await db.execute(select(func.count(User.id)).where(User.created_at >= thirty_days_ago))
    ).scalar() or 0

    tier_rows = (
        await db.execute(
            select(func.lower(User.tier), func.count(User.id)).group_by(func.lower(User.tier))
        )
    ).all()
    users_by_tier = {tier or "free": count for tier, count in tier_rows}

    pro_count = users_by_tier.get("pro", 0)
    team_count = users_by_tier.get("team", 0) + users_by_tier.get("institution", 0)
    estimated_mrr_usd = (pro_count * 19) + (team_count * 79)

    total_quizzes = (await db.execute(select(func.count(Quiz.id)))).scalar() or 0
    new_quizzes_7d = (
        await db.execute(select(func.count(Quiz.id)).where(Quiz.created_at >= seven_days_ago))
    ).scalar() or 0
    total_quiz_questions = (await db.execute(select(func.count(QuizQuestion.id)))).scalar() or 0
    total_generated_questions = (await db.execute(select(func.count(Question.id)))).scalar() or 0
    new_questions_7d = (
        await db.execute(select(func.count(Question.id)).where(Question.created_at >= seven_days_ago))
    ).scalar() or 0

    total_tenants = (await db.execute(select(func.count(Tenant.id)))).scalar() or 0
    active_api_keys = (
        await db.execute(select(func.count(APIKey.id)).where(APIKey.is_active == True))
    ).scalar() or 0

    # Pedagogical breakdowns from Question table
    qtype_rows = (
        await db.execute(
            select(func.lower(Question.qtype), func.count(Question.id)).group_by(func.lower(Question.qtype))
        )
    ).all()
    questions_by_type = {qt or "mcq": cnt for qt, cnt in qtype_rows}

    diff_rows = (
        await db.execute(
            select(func.lower(Question.difficulty), func.count(Question.id)).group_by(
                func.lower(Question.difficulty)
            )
        )
    ).all()
    questions_by_difficulty = {df or "medium": cnt for df, cnt in diff_rows}

    blooms_rows = (
        await db.execute(
            select(Question.blooms_level, func.count(Question.id)).group_by(Question.blooms_level)
        )
    ).all()
    questions_by_blooms = {(bl or "Understand"): cnt for bl, cnt in blooms_rows}

    subject_rows = (
        await db.execute(
            select(func.coalesce(Question.subject, "General"), func.count(Question.id))
            .group_by(func.coalesce(Question.subject, "General"))
            .order_by(func.count(Question.id).desc())
            .limit(6)
        )
    ).all()
    top_subjects = [{"subject": subj or "General", "count": cnt} for subj, cnt in subject_rows]

    return {
        "total_users": total_users,
        "active_users": active_users,
        "admin_users": admin_users,
        "new_users_7d": new_users_7d,
        "new_users_30d": new_users_30d,
        "users_by_tier": users_by_tier,
        "estimated_mrr_usd": estimated_mrr_usd,
        "total_quizzes": total_quizzes,
        "new_quizzes_7d": new_quizzes_7d,
        "total_quiz_questions": total_quiz_questions,
        "total_generated_questions": total_generated_questions,
        "new_questions_7d": new_questions_7d,
        "total_tenants": total_tenants,
        "active_api_keys": active_api_keys,
        "questions_by_type": questions_by_type,
        "questions_by_difficulty": questions_by_difficulty,
        "questions_by_blooms": questions_by_blooms,
        "top_subjects": top_subjects,
    }


# ============================================================================
# 2. EDUCATOR ACCOUNTS, DEEP USER INSPECTOR & CSV EXPORT
# ============================================================================

@router.get("/users", status_code=status.HTTP_200_OK)
async def list_users(
    search: Optional[str] = Query(None, description="Search by email or name"),
    tier: Optional[str] = Query(None, description="Filter by user tier"),
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List educator accounts with usage stats and quiz counts."""
    stmt = select(User).order_by(User.created_at.desc())

    if tier and tier.strip() and tier.strip().lower() != "all":
        t = tier.strip().lower()
        if t == "admin":
            stmt = stmt.where((User.is_admin == True) | (func.lower(User.tier) == "admin"))
        else:
            stmt = stmt.where(func.lower(User.tier) == t)

    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            func.lower(User.email).like(q) | func.lower(func.coalesce(User.full_name, "")).like(q)
        )

    users = (await db.execute(stmt)).scalars().all()

    quiz_counts_rows = (
        await db.execute(select(Quiz.user_id, func.count(Quiz.id)).group_by(Quiz.user_id))
    ).all()
    quiz_counts = {uid: cnt for uid, cnt in quiz_counts_rows}

    user_list = []
    for u in users:
        d = u.to_dict()
        d["quiz_count"] = quiz_counts.get(u.id, 0)
        user_list.append(d)

    return {"users": user_list, "total": len(user_list)}


@router.get("/users/export", status_code=status.HTTP_200_OK)
async def export_users_csv(
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Export all educator accounts and usage telemetry as a CSV download."""
    users = (await db.execute(select(User).order_by(User.created_at.desc()))).scalars().all()
    quiz_counts_rows = (
        await db.execute(select(Quiz.user_id, func.count(Quiz.id)).group_by(Quiz.user_id))
    ).all()
    quiz_counts = {uid: cnt for uid, cnt in quiz_counts_rows}

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "id",
        "email",
        "full_name",
        "tier",
        "is_admin",
        "is_active",
        "monthly_generations_used",
        "monthly_limit",
        "monthly_questions_generated",
        "monthly_questions_limit",
        "saved_quizzes",
        "paystack_customer_code",
        "created_at",
    ])
    for u in users:
        d = u.to_dict()
        writer.writerow([
            d["id"],
            d["email"],
            d["full_name"] or "",
            d["tier"],
            d["is_admin"],
            d["is_active"],
            d["monthly_generations_used"],
            d["monthly_limit"],
            d["monthly_questions_generated"],
            d["monthly_questions_limit"],
            quiz_counts.get(u.id, 0),
            d["paystack_customer_code"] or "",
            d["created_at"] or "",
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="qgen_educators_export.csv"'},
    )


@router.get("/users/{user_id}", status_code=status.HTTP_200_OK)
async def get_user_detail_by_admin(
    user_id: str,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Inspect a user's full profile, Paystack metadata, saved quiz banks, and recent audit history."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    quizzes = (
        await db.execute(
            select(Quiz)
            .options(selectinload(Quiz.questions))
            .where(Quiz.user_id == user.id)
            .order_by(Quiz.created_at.desc())
        )
    ).scalars().all()

    audit_entries = (
        await db.execute(
            select(AdminAuditLog)
            .where(AdminAuditLog.target_type == "user", AdminAuditLog.target_id == user.id)
            .order_by(AdminAuditLog.created_at.desc())
            .limit(20)
        )
    ).scalars().all()

    user_dict = user.to_dict()
    user_dict["paystack_subscription_code"] = user.paystack_subscription_code
    user_dict["quiz_count"] = len(quizzes)

    return {
        "user": user_dict,
        "quizzes": [q.to_dict(include_questions=False) for q in quizzes],
        "audit_logs": [a.to_dict() for a in audit_entries],
    }


@router.post("/users", status_code=status.HTTP_201_CREATED)
async def create_user_by_admin(
    body: AdminCreateUserRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new educator or admin account directly from the Admin Console."""
    clean_email = body.email.strip().lower()
    existing = (await db.execute(select(User).where(User.email == clean_email))).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email address already exists.",
        )

    clean_tier = (body.tier or "free").strip().lower()
    if clean_tier not in VALID_USER_TIERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid tier '{body.tier}'. Valid tiers: {', '.join(sorted(VALID_USER_TIERS))}",
        )

    is_admin = bool(body.is_admin or clean_tier == "admin")
    final_tier = "admin" if is_admin else clean_tier

    new_user = User(
        email=clean_email,
        hashed_password=hash_password(body.password),
        full_name=body.full_name,
        tier=final_tier,
        is_admin=is_admin,
        is_active=True,
    )
    db.add(new_user)
    await db.flush()

    await record_audit_log(
        db,
        admin=current_admin,
        action="user.created",
        target_type="user",
        target_id=new_user.id,
        summary=f"Created {'admin' if is_admin else final_tier} account for {clean_email}",
        details={"email": clean_email, "tier": final_tier, "is_admin": is_admin},
    )

    await db.commit()
    await db.refresh(new_user)

    user_dict = new_user.to_dict()
    user_dict["quiz_count"] = 0
    return {"user": user_dict}


@router.patch("/users/{user_id}", status_code=status.HTTP_200_OK)
async def update_user_by_admin(
    user_id: str,
    body: AdminUpdateUserRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a user's tier, admin role, active status, password, or monthly quota counters."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if user.id == current_admin.id:
        if body.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own active admin account.",
            )
        if body.is_admin is False or (body.tier and body.tier.strip().lower() != "admin" and body.is_admin is not True):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove admin privileges from your own account.",
            )

    changes: Dict[str, Any] = {}
    action_tag = "user.updated"

    if body.full_name is not None:
        user.full_name = body.full_name.strip() or None
        changes["full_name"] = user.full_name

    if body.tier is not None:
        clean_tier = body.tier.strip().lower()
        if clean_tier not in VALID_USER_TIERS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid tier '{body.tier}'. Valid tiers: {', '.join(sorted(VALID_USER_TIERS))}",
            )
        user.tier = clean_tier
        changes["tier"] = clean_tier
        action_tag = "user.tier_changed"
        if clean_tier == "admin":
            user.is_admin = True
        elif body.is_admin is None:
            user.is_admin = False

    if body.is_admin is not None:
        user.is_admin = body.is_admin
        changes["is_admin"] = body.is_admin
        if body.is_admin:
            user.tier = "admin"
        elif (user.tier or "").lower() == "admin" and body.tier is None:
            user.tier = "free"

    if body.is_active is not None:
        user.is_active = body.is_active
        changes["is_active"] = body.is_active
        action_tag = "user.status_toggled"

    if body.new_password:
        if len(body.new_password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be at least 6 characters long.",
            )
        user.hashed_password = hash_password(body.new_password)
        changes["password_reset"] = True
        action_tag = "user.password_reset"

    if body.reset_quota:
        user.monthly_generations_used = 0
        user.monthly_questions_generated = 0
        changes["reset_quota"] = True
        action_tag = "user.quota_reset"

    if body.monthly_generations_used is not None:
        user.monthly_generations_used = max(0, body.monthly_generations_used)
        changes["monthly_generations_used"] = user.monthly_generations_used

    if body.monthly_questions_generated is not None:
        user.monthly_questions_generated = max(0, body.monthly_questions_generated)
        changes["monthly_questions_generated"] = user.monthly_questions_generated

    await record_audit_log(
        db,
        admin=current_admin,
        action=action_tag,
        target_type="user",
        target_id=user.id,
        summary=f"Updated account {user.email} ({', '.join(f'{k}={v}' for k, v in changes.items())})",
        details={"email": user.email, "changes": changes},
    )

    await db.commit()
    await db.refresh(user)

    quiz_count = (
        await db.execute(select(func.count(Quiz.id)).where(Quiz.user_id == user.id))
    ).scalar() or 0
    user_dict = user.to_dict()
    user_dict["quiz_count"] = quiz_count
    return {"user": user_dict}


@router.delete("/users/{user_id}", status_code=status.HTTP_200_OK)
async def delete_user_by_admin(
    user_id: str,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Permanently delete a user account."""
    if user_id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own active admin account.",
        )

    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    deleted_email = user.email
    await db.delete(user)

    await record_audit_log(
        db,
        admin=current_admin,
        action="user.deleted",
        target_type="user",
        target_id=user_id,
        summary=f"Deleted user account {deleted_email}",
        details={"email": deleted_email},
    )

    await db.commit()
    return {"status": "deleted", "user_id": user_id}


# ============================================================================
# 3. GLOBAL QUIZ BANK & CONTENT MODERATION
# ============================================================================

@router.get("/quizzes", status_code=status.HTTP_200_OK)
async def list_all_quizzes_by_admin(
    search: Optional[str] = Query(None, description="Search by title, subject, or owner email"),
    education_level: Optional[str] = Query(None, description="Filter by education level code"),
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List and search all saved Quiz Banks across all educators for content moderation."""
    stmt = (
        select(Quiz, User.email, User.full_name)
        .outerjoin(User, Quiz.user_id == User.id)
        .options(selectinload(Quiz.questions))
        .order_by(Quiz.created_at.desc())
    )

    if education_level and education_level.strip() and education_level.strip().lower() != "all":
        stmt = stmt.where(Quiz.education_level == education_level.strip())

    if search and search.strip():
        q = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            func.lower(Quiz.title).like(q)
            | func.lower(func.coalesce(Quiz.subject, "")).like(q)
            | func.lower(func.coalesce(User.email, "")).like(q)
        )

    rows = (await db.execute(stmt)).all()
    quiz_list = []
    for quiz_obj, owner_email, owner_name in rows:
        d = quiz_obj.to_dict(include_questions=False)
        d["owner_email"] = owner_email or "Unknown"
        d["owner_name"] = owner_name or ""
        quiz_list.append(d)

    return {"quizzes": quiz_list, "total": len(quiz_list)}


@router.get("/quizzes/{quiz_id}", status_code=status.HTTP_200_OK)
async def get_quiz_detail_by_admin(
    quiz_id: str,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Inspect a Quiz Bank and all its questions."""
    stmt = (
        select(Quiz, User.email, User.full_name)
        .outerjoin(User, Quiz.user_id == User.id)
        .options(selectinload(Quiz.questions))
        .where(Quiz.id == quiz_id)
    )
    row = (await db.execute(stmt)).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    quiz_obj, owner_email, owner_name = row
    d = quiz_obj.to_dict(include_questions=True)
    d["owner_email"] = owner_email or "Unknown"
    d["owner_name"] = owner_name or ""
    return {"quiz": d}


@router.delete("/quizzes/{quiz_id}", status_code=status.HTTP_200_OK)
async def delete_quiz_by_admin(
    quiz_id: str,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete any Quiz Bank across the platform and log the moderation action."""
    quiz = (await db.execute(select(Quiz).where(Quiz.id == quiz_id))).scalar_one_or_none()
    if not quiz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quiz not found.")

    quiz_title = quiz.title
    owner_id = quiz.user_id
    await db.delete(quiz)

    await record_audit_log(
        db,
        admin=current_admin,
        action="quiz.deleted",
        target_type="quiz",
        target_id=quiz_id,
        summary=f"Deleted quiz bank '{quiz_title}' (owner={owner_id})",
        details={"title": quiz_title, "user_id": owner_id},
    )

    await db.commit()
    return {"status": "deleted", "quiz_id": quiz_id}


# ============================================================================
# 4. B2B TENANT & API KEY GOVERNANCE
# ============================================================================

@router.get("/tenants", status_code=status.HTTP_200_OK)
async def list_tenants_by_admin(
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all B2B API tenants and their API key counts."""
    tenants = (await db.execute(select(Tenant).order_by(Tenant.created_at.desc()))).scalars().all()
    key_rows = (
        await db.execute(
            select(APIKey.tenant_id, func.count(APIKey.id))
            .where(APIKey.is_active == True)
            .group_by(APIKey.tenant_id)
        )
    ).all()
    active_key_counts = {tid: cnt for tid, cnt in key_rows}

    tenant_list = []
    for t in tenants:
        d = t.to_dict()
        d["active_keys_count"] = active_key_counts.get(t.id, 0)
        tenant_list.append(d)

    return {"tenants": tenant_list, "total": len(tenant_list)}


@router.patch("/tenants/{tenant_id}", status_code=status.HTTP_200_OK)
async def update_tenant_by_admin(
    tenant_id: str,
    body: AdminUpdateTenantRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Update a B2B tenant's tier, monthly credit quota, or active status."""
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    changes: Dict[str, Any] = {}
    if body.name is not None and body.name.strip():
        tenant.name = body.name.strip()
        changes["name"] = tenant.name

    if body.tier is not None:
        clean_tier = body.tier.strip().lower()
        if clean_tier not in VALID_TENANT_TIERS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid tenant tier '{body.tier}'.",
            )
        tenant.tier = clean_tier
        changes["tier"] = clean_tier

    if body.monthly_quota is not None:
        tenant.monthly_quota = max(0, body.monthly_quota)
        changes["monthly_quota"] = tenant.monthly_quota

    if body.is_active is not None:
        tenant.is_active = body.is_active
        changes["is_active"] = tenant.is_active

    await record_audit_log(
        db,
        admin=current_admin,
        action="tenant.updated",
        target_type="tenant",
        target_id=tenant.id,
        summary=f"Updated tenant '{tenant.name}' ({', '.join(f'{k}={v}' for k, v in changes.items())})",
        details={"tenant_name": tenant.name, "changes": changes},
    )

    await db.commit()
    await db.refresh(tenant)

    active_keys = (
        await db.execute(
            select(func.count(APIKey.id)).where(
                APIKey.tenant_id == tenant.id, APIKey.is_active == True
            )
        )
    ).scalar() or 0
    d = tenant.to_dict()
    d["active_keys_count"] = active_keys
    return {"tenant": d}


@router.get("/tenants/{tenant_id}/api-keys", status_code=status.HTTP_200_OK)
async def list_tenant_api_keys_by_admin(
    tenant_id: str,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all API keys (active and revoked) issued to a specific B2B tenant."""
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    keys = (
        await db.execute(
            select(APIKey).where(APIKey.tenant_id == tenant_id).order_by(APIKey.created_at.desc())
        )
    ).scalars().all()
    return {"tenant": tenant.to_dict(), "api_keys": [k.to_dict() for k in keys]}


@router.post("/tenants/{tenant_id}/api-keys", status_code=status.HTTP_201_CREATED)
async def create_tenant_api_key_by_admin(
    tenant_id: str,
    body: AdminCreateApiKeyRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Issue a new API key on behalf of a B2B tenant."""
    tenant = (await db.execute(select(Tenant).where(Tenant.id == tenant_id))).scalar_one_or_none()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tenant not found.")

    raw_secret = f"qg_live_{secrets.token_urlsafe(24)}"
    key_prefix = raw_secret[:14]
    key_hash = hashlib.sha256(raw_secret.encode("utf-8")).hexdigest()

    new_key = APIKey(
        tenant_id=tenant.id,
        name=body.name.strip() or "Admin Issued Key",
        key_prefix=key_prefix,
        key_hash=key_hash,
        rate_limit_rpm=body.rate_limit_rpm,
        is_active=True,
    )
    db.add(new_key)
    await db.flush()

    await record_audit_log(
        db,
        admin=current_admin,
        action="api_key.created",
        target_type="api_key",
        target_id=new_key.id,
        summary=f"Issued API key '{new_key.name}' ({key_prefix}...) for tenant '{tenant.name}'",
        details={"tenant_id": tenant.id, "key_prefix": key_prefix, "rate_limit_rpm": body.rate_limit_rpm},
    )

    await db.commit()
    await db.refresh(new_key)

    key_dict = new_key.to_dict()
    key_dict["secret_key"] = raw_secret
    return {"api_key": key_dict}


@router.patch("/api-keys/{key_id}", status_code=status.HTTP_200_OK)
async def update_api_key_by_admin(
    key_id: str,
    body: AdminUpdateApiKeyRequest,
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Modify an API key's RPM rate limit, label, or active/revoked status."""
    api_key = (await db.execute(select(APIKey).where(APIKey.id == key_id))).scalar_one_or_none()
    if not api_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="API Key not found.")

    changes: Dict[str, Any] = {}
    if body.name is not None and body.name.strip():
        api_key.name = body.name.strip()
        changes["name"] = api_key.name

    if body.rate_limit_rpm is not None:
        api_key.rate_limit_rpm = body.rate_limit_rpm
        changes["rate_limit_rpm"] = api_key.rate_limit_rpm

    if body.is_active is not None:
        api_key.is_active = body.is_active
        changes["is_active"] = api_key.is_active

    await record_audit_log(
        db,
        admin=current_admin,
        action="api_key.updated",
        target_type="api_key",
        target_id=api_key.id,
        summary=f"Updated API key {api_key.key_prefix}... ({', '.join(f'{k}={v}' for k, v in changes.items())})",
        details={"tenant_id": api_key.tenant_id, "changes": changes},
    )

    await db.commit()
    await db.refresh(api_key)
    return {"api_key": api_key.to_dict()}


# ============================================================================
# 5. SYSTEM HEALTH, LIVE ASYNC JOBS MONITOR & IMMUTABLE AUDIT LOG
# ============================================================================

@router.get("/system", status_code=status.HTTP_200_OK)
async def get_system_status_by_admin(
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Inspect system health, database latency, temporary upload cache size, and live async jobs."""
    from routers.tasks import tasks_store

    # 1. Database ping latency
    t0 = time.perf_counter()
    db_status = "connected"
    try:
        await db.execute(select(func.count(User.id)))
        db_latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    except Exception as exc:
        db_status = f"error: {str(exc)[:80]}"
        db_latency_ms = -1.0

    # 2. Upload cache directory inspection
    upload_dir = settings.UPLOAD_DIR
    temp_file_count = 0
    temp_bytes = 0
    if upload_dir and os.path.isdir(upload_dir):
        try:
            with os.scandir(upload_dir) as entries:
                for entry in entries:
                    if not entry.name.startswith(".") and entry.is_file(follow_symlinks=False):
                        temp_file_count += 1
                        temp_bytes += entry.stat(follow_symlinks=False).st_size
        except Exception:
            pass

    # 3. Live async jobs summary
    jobs = []
    for tid, tdata in list(tasks_store.items()):
        jobs.append({
            "task_id": tid,
            "status": tdata.get("status", "unknown"),
            "progress": tdata.get("progress", 0),
            "stage": tdata.get("stage", ""),
            "question_count": len(tdata.get("questions") or []),
            "error": tdata.get("error"),
            "created_at": tdata.get("created_at"),
            "updated_at": tdata.get("updated_at"),
        })
    jobs.sort(key=lambda x: x.get("updated_at") or "", reverse=True)

    return {
        "environment": settings.ENVIRONMENT,
        "database": {"status": db_status, "latency_ms": db_latency_ms},
        "groq_configured": bool(settings.GROQ_API_KEY),
        "paystack_configured": bool(settings.PAYSTACK_SECRET_KEY),
        "upload_cache": {
            "directory": upload_dir,
            "file_count": temp_file_count,
            "size_bytes": temp_bytes,
            "size_mb": round(temp_bytes / (1024 * 1024), 3),
            "ttl_seconds": settings.UPLOAD_TTL_SECONDS,
            "max_document_size_mb": settings.MAX_DOCUMENT_SIZE_MB,
            "max_image_size_mb": settings.MAX_IMAGE_SIZE_MB,
        },
        "async_jobs": jobs[:50],
    }


@router.post("/system/purge-uploads", status_code=status.HTTP_200_OK)
async def purge_temporary_uploads_by_admin(
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Immediately purge all temporary files in UPLOAD_DIR."""
    removed = cleanup_expired_uploads(settings.UPLOAD_DIR, max_age_seconds=0)

    await record_audit_log(
        db,
        admin=current_admin,
        action="system.uploads_purged",
        target_type="system",
        target_id="upload_cache",
        summary=f"Purged {removed} temporary file(s) from {settings.UPLOAD_DIR}",
        details={"removed_files": removed, "directory": settings.UPLOAD_DIR},
    )
    await db.commit()
    return {"status": "purged", "removed_files": removed}


@router.get("/audit-logs", status_code=status.HTTP_200_OK)
async def list_audit_logs_by_admin(
    target_type: Optional[str] = Query(None, description="Filter by target_type"),
    limit: int = Query(100, ge=1, le=500),
    current_admin: User = Depends(get_current_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List recent immutable administrative audit logs."""
    stmt = select(AdminAuditLog).order_by(AdminAuditLog.created_at.desc()).limit(limit)
    if target_type and target_type.strip() and target_type.strip().lower() != "all":
        stmt = stmt.where(AdminAuditLog.target_type == target_type.strip().lower())

    logs = (await db.execute(stmt)).scalars().all()
    return {"audit_logs": [entry.to_dict() for entry in logs], "total": len(logs)}
