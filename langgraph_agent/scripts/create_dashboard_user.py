"""Create (or reset) a dashboard login user and write its login to a local file.

    cd langgraph_agent
    python scripts/create_dashboard_user.py --email admin@elarion.local --name "Dev Admin" \
        --role admin --out C:/Users/<you>/Documents/elarion_dev_admin_login.txt

The password is random and is written ONLY to --out (never printed). By default this
runs on the Neon DEV branch (.env.test) and refuses the main database; pass
--env-file .env --confirm-main to create a user on main.
"""
import argparse
import asyncio
import os
import secrets
import sys
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
AGENT = os.path.dirname(HERE)
sys.path[:0] = [os.path.join(AGENT, "tests"), AGENT, os.path.dirname(AGENT)]

ROLES = ("admin", "manager", "coordinator", "viewer")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--email", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--role", required=True, choices=ROLES)
    ap.add_argument("--out", required=True, help="local file that receives the login (outside the repo)")
    ap.add_argument("--env-file", default=".env.test")
    ap.add_argument("--confirm-main", action="store_true")
    args = ap.parse_args()

    out = os.path.abspath(args.out)
    repo = os.path.dirname(AGENT)
    try:
        inside_repo = os.path.commonpath([out, repo]) == repo
    except ValueError:          # different drives
        inside_repo = False
    if inside_repo:
        print("Refusing: --out must be outside the repository so the login is never committed.")
        return 2

    if args.env_file == ".env.test":
        import safety_guard
        safety_guard._load_environment()
        safety_guard._guard_database()       # dev branch only
        where = "Neon DEV branch"
    else:
        if not args.confirm_main:
            print("Refusing: creating a user outside the dev branch needs --confirm-main.")
            return 2
        from dotenv import load_dotenv
        load_dotenv(os.path.join(AGENT, args.env_file), override=True)
        where = f"database from {args.env_file}"

    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    from app.services.auth_service import auth_service
    from database.user_repository import user_repository

    password = secrets.token_urlsafe(15)
    email = args.email.strip().lower()

    async def run():
        existing = await user_repository.get_user_by_email(email)
        user_id = existing["user_id"] if existing else f"USR-{uuid.uuid4().hex[:8].upper()}"
        await user_repository.upsert_user(user_id, email, args.name.strip(), args.role,
                                          auth_service.get_password_hash(password))
        return user_id, bool(existing)

    user_id, reset = asyncio.run(run())
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write("Elarion dashboard login\n"
                f"Database: {where}\n"
                f"Email:    {email}\n"
                f"Password: {password}\n"
                f"Role:     {args.role}\n\n"
                "Change this password after your first login (avatar menu > Change password),\n"
                "then delete this file.\n")
    print(f"{'Reset' if reset else 'Created'} {args.role} user {user_id} <{email}> on the {where}.")
    print(f"Login written to {out} (password not shown here).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
