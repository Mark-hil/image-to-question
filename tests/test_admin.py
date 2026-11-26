import uuid
import pytest
from httpx import AsyncClient, ASGITransport

from main import app
from database import init_db, async_session_maker
from utils.auth import ensure_admin_user, create_access_token
from utils.usage_limits import get_user_quota_info


@pytest.mark.anyio
async def test_admin_provisioning_and_unlimited_quota():
    await init_db()
    admin_email = f"admin_{uuid.uuid4().hex[:8]}@test.com"

    async with async_session_maker() as db:
        admin_user = await ensure_admin_user(
            db,
            email=admin_email,
            password="AdminPassword123!",
            full_name="Test Super Admin",
        )
        assert admin_user.is_admin is True
        assert admin_user.tier == "admin"

        quota = get_user_quota_info(admin_user)
        assert quota["max_questions_per_quiz"] == 100
        assert quota["is_quota_exhausted"] is False
        assert quota["monthly_limit"] >= 999999

        user_dict = admin_user.to_dict()
        assert user_dict["is_admin"] is True
        assert user_dict["max_questions_per_quiz"] == 100
        assert user_dict["is_quota_exhausted"] is False

        await db.delete(admin_user)
        await db.commit()


@pytest.mark.anyio
async def test_enterprise_admin_modules():
    await init_db()
    admin_email = f"root_{uuid.uuid4().hex[:8]}@test.com"
    normal_email = f"teacher_{uuid.uuid4().hex[:8]}@test.com"
    tenant_email = f"b2b_{uuid.uuid4().hex[:8]}@corp.com"

    async with async_session_maker() as db:
        admin_user = await ensure_admin_user(
            db,
            email=admin_email,
            password="AdminPassword123!",
            full_name="Root Admin",
        )
        admin_token = create_access_token({"sub": admin_user.id, "email": admin_user.email})

    headers = {"Authorization": f"Bearer {admin_token}"}
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Register a regular educator account and save a quiz bank
        reg_res = await client.post(
            "/api/auth/register",
            json={"email": normal_email, "password": "TeacherPassword123", "full_name": "Regular Teacher"},
        )
        assert reg_res.status_code == 201
        normal_token = reg_res.json()["access_token"]
        normal_user_id = reg_res.json()["user"]["id"]

        quiz_res = await client.post(
            "/api/quizzes",
            headers={"Authorization": f"Bearer {normal_token}"},
            json={
                "title": "Admin Moderation Test Quiz",
                "subject": "Biology",
                "education_level": "sss_1",
                "questions": [
                    {
                        "question_text": "What is the powerhouse of the cell?",
                        "answer_text": "Mitochondria",
                        "choices": ["Mitochondria", "Nucleus", "Ribosome", "Golgi"],
                        "rationale": "ATP synthesis occurs in mitochondria.",
                        "qtype": "mcq",
                        "difficulty": "easy",
                        "blooms_level": "Remember",
                    }
                ],
            },
        )
        assert quiz_res.status_code == 201
        quiz_id = quiz_res.json()["quiz"]["id"]

        # 2. Regular user is blocked from /api/admin/stats with 403
        forbidden_res = await client.get(
            "/api/admin/stats",
            headers={"Authorization": f"Bearer {normal_token}"},
        )
        assert forbidden_res.status_code == 403

        # 3. Module 1: Executive Analytics & Pedagogical Telemetry
        stats_res = await client.get("/api/admin/stats", headers=headers)
        assert stats_res.status_code == 200
        stats_data = stats_res.json()
        assert stats_data["total_users"] >= 2
        assert "estimated_mrr_usd" in stats_data
        assert "questions_by_blooms" in stats_data
        assert "top_subjects" in stats_data

        # 4. Module 2: Deep User Inspector, Password Reset, Quota Reset & CSV Export
        patch_res = await client.patch(
            f"/api/admin/users/{normal_user_id}",
            headers=headers,
            json={"tier": "pro", "reset_quota": True, "new_password": "NewSupportPassword123"},
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["user"]["tier"] == "pro"

        detail_res = await client.get(f"/api/admin/users/{normal_user_id}", headers=headers)
        assert detail_res.status_code == 200
        assert len(detail_res.json()["quizzes"]) == 1
        assert len(detail_res.json()["audit_logs"]) >= 1

        csv_res = await client.get("/api/admin/users/export", headers=headers)
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers.get("content-type", "")
        assert normal_email in csv_res.text

        # 5. Module 3: Global Quiz Bank Moderation
        quizzes_res = await client.get(
            "/api/admin/quizzes?search=Admin%20Moderation",
            headers=headers,
        )
        assert quizzes_res.status_code == 200
        assert any(q["id"] == quiz_id for q in quizzes_res.json()["quizzes"])

        q_detail_res = await client.get(f"/api/admin/quizzes/{quiz_id}", headers=headers)
        assert q_detail_res.status_code == 200
        assert len(q_detail_res.json()["quiz"]["questions"]) == 1

        q_del_res = await client.delete(f"/api/admin/quizzes/{quiz_id}", headers=headers)
        assert q_del_res.status_code == 200

        # 6. Module 4: B2B Tenant & API Key Governance
        t_reg = await client.post(
            "/api/tenants/register",
            json={"name": "Acme EdTech", "email": tenant_email, "tier": "starter"},
        )
        assert t_reg.status_code in (200, 201)
        tenant_id = t_reg.json()["tenant"]["id"]

        k_create = await client.post(
            f"/api/admin/tenants/{tenant_id}/api-keys",
            headers=headers,
            json={"name": "Admin Provisioned Key", "rate_limit_rpm": 120},
        )
        assert k_create.status_code == 201
        created_key = k_create.json()["api_key"]
        assert created_key["secret_key"].startswith("qg_live_")

        k_update = await client.patch(
            f"/api/admin/api-keys/{created_key['id']}",
            headers=headers,
            json={"rate_limit_rpm": 300, "is_active": False},
        )
        assert k_update.status_code == 200
        assert k_update.json()["api_key"]["rate_limit_rpm"] == 300
        assert k_update.json()["api_key"]["is_active"] is False

        # 7. Module 5: System Health, Upload Purge & Immutable Audit Logs
        sys_res = await client.get("/api/admin/system", headers=headers)
        assert sys_res.status_code == 200
        assert sys_res.json()["database"]["status"] == "connected"

        purge_res = await client.post("/api/admin/system/purge-uploads", headers=headers)
        assert purge_res.status_code == 200

        logs_res = await client.get("/api/admin/audit-logs", headers=headers)
        assert logs_res.status_code == 200
        actions_logged = {entry["action"] for entry in logs_res.json()["audit_logs"]}
        assert "quiz.deleted" in actions_logged
        assert "api_key.created" in actions_logged
        assert "system.uploads_purged" in actions_logged

        # 8. Delete normal user account and clean up test artifacts
        del_res = await client.delete(f"/api/admin/users/{normal_user_id}", headers=headers)
        assert del_res.status_code == 200

    from sqlalchemy import delete
    from models.tenant import Tenant
    from models.audit_log import AdminAuditLog
    from models.user import User

    async with async_session_maker() as db:
        await db.execute(delete(Tenant).where(Tenant.email == tenant_email))
        await db.execute(delete(AdminAuditLog).where(AdminAuditLog.admin_email == admin_email))
        await db.execute(delete(User).where(User.email == admin_email))
        await db.commit()
