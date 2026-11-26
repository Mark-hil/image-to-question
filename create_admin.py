#!/usr/bin/env python3
"""
CLI utility to create or promote a System Administrator account.

Usage:
  uv run python create_admin.py --email admin@example.com --password YourPassword123 --name "Admin"

Or run interactively (prompts for email/password if not passed via flags or .env):
  uv run python create_admin.py
"""
import argparse
import asyncio
import getpass
import sys
from sqlalchemy import select

from config import settings
from database import init_db, async_session_maker, engine
from models.user import User
from utils.auth import ensure_admin_user


async def _main() -> int:
    parser = argparse.ArgumentParser(description="Create or promote a QGen AI Admin user.")
    parser.add_argument("--email", type=str, default=settings.ADMIN_EMAIL, help="Admin email address")
    parser.add_argument("--password", type=str, default=settings.ADMIN_PASSWORD, help="Admin password (min 6 chars)")
    parser.add_argument("--name", type=str, default=settings.ADMIN_FULL_NAME, help="Admin full name")
    args = parser.parse_args()

    email = (args.email or "").strip()
    password = args.password
    name = (args.name or "System Administrator").strip()

    if not email and sys.stdin.isatty():
        email = input("Enter admin email address: ").strip()

    if not email:
        print(
            "Error: Please provide --email <email> --password <password> or set ADMIN_EMAIL & ADMIN_PASSWORD in .env.",
            file=sys.stderr,
        )
        return 1

    try:
        await init_db()
        async with async_session_maker() as db:
            existing = (
                await db.execute(select(User).where(User.email == email.lower()))
            ).scalar_one_or_none()

            if not existing and (not password or len(password) < 6):
                if sys.stdin.isatty():
                    while not password or len(password) < 6:
                        password = getpass.getpass("Enter password for new admin (min 6 characters): ")
                        if len(password) < 6:
                            print("Password must be at least 6 characters long.")
                else:
                    print(
                        f"❌ Account '{email}' does not exist yet. Pass --password <min_6_chars> (or set ADMIN_PASSWORD in .env) to create it.",
                        file=sys.stderr,
                    )
                    return 1

            user = await ensure_admin_user(
                db,
                email=email,
                password=password,
                full_name=name,
            )
            print("✅ Admin account ready!")
            print(f"   ID:       {user.id}")
            print(f"   Email:    {user.email}")
            print(f"   Name:     {user.full_name}")
            print(f"   Tier:     {user.tier} (is_admin={user.is_admin})")
            print(f"   Limits:   100 questions/upload • Unlimited monthly quota")
        return 0
    except Exception as exc:
        print(f"❌ Failed to configure admin account: {exc}", file=sys.stderr)
        return 1
    finally:
        await engine.dispose()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_main()))
