"""Dashboard login (P10-1): JWT login, logout, current user, change password.

Tokens are stateless JWTs (JWT_ACCESS_TOKEN_EXPIRE_MINUTES, default 60). Logout is
done by the dashboard dropping its token; the endpoint records it in the audit log.
Repeated wrong passwords for one email are refused for a while (in memory).
"""
import logging
import time
from collections import defaultdict
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, Response, Security, status
from fastapi.security import OAuth2PasswordRequestForm

from app.api import auth as api_auth
from app.api.auth import AuthenticatedUser, ROLE_RANK, normalize_role, require_auth
from app.api.schemas import ChangePasswordRequest, TokenResponse, UserResponse
from app.services.auth_service import auth_service
from database.user_repository import user_repository

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])

MAX_FAILURES = 5                 # wrong passwords per email ...
LOCKOUT_SECONDS = 15 * 60        # ... within this window lock the email for the window
MIN_PASSWORD_LENGTH = 12
_failures: Dict[str, List[float]] = defaultdict(list)

_BAD_LOGIN = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect email or password",
                           headers={"WWW-Authenticate": "Bearer"})


def _recent_failures(email: str) -> List[float]:
    now = time.time()
    _failures[email] = [t for t in _failures[email] if now - t < LOCKOUT_SECONDS]
    return _failures[email]


async def _audit(action: str, actor: str, details: str) -> None:
    try:
        from database.audit_repository import audit_repository
        await audit_repository.create_audit_log(action=action, actor=actor, details=details)
    except Exception as e:  # the audit log never blocks a login or logout
        logger.warning(f"Audit log failed for {action}: {e}")


@router.post("/login", response_model=TokenResponse, summary="Dashboard Login",
             description="Exchange email and password for a JWT access token.")
async def login(form_data: OAuth2PasswordRequestForm = Depends()) -> TokenResponse:
    email = (form_data.username or "").strip().lower()
    if len(_recent_failures(email)) >= MAX_FAILURES:
        logger.warning(f"Login refused for {email}: too many failed attempts")
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail="Too many failed attempts. Try again in 15 minutes.")

    user = await user_repository.get_user_by_email(email)
    role = normalize_role(user.get("role")) if user else ""
    if not user or not auth_service.verify_password(form_data.password, user["password_hash"]):
        _failures[email].append(time.time())
        logger.warning(f"Failed login attempt for {email}")
        raise _BAD_LOGIN
    if not user.get("active", True):
        logger.warning(f"Login attempt for inactive user: {email}")
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive")
    if role not in ROLE_RANK:
        logger.warning(f"Login refused for {email}: unknown role {user.get('role')!r}")
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account has no dashboard role")

    _failures.pop(email, None)
    token = auth_service.create_access_token(data={"sub": user["user_id"], "role": role})
    await user_repository.record_login(user["user_id"])
    await _audit("AUTH_LOGIN_SUCCESS", f"{role}:{user['user_id']}", f"Dashboard login for {user['email']}")
    return TokenResponse(access_token=token, token_type="bearer")


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT, summary="Dashboard Logout")
async def logout(user: AuthenticatedUser = Security(require_auth)) -> Response:
    await _audit("AUTH_LOGOUT", f"{user.role}:{user.key_identifier}", "Dashboard logout")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserResponse, summary="Get Current Dashboard User",
            description="Returns the currently authenticated dashboard user details.")
async def get_current_user_details(user: AuthenticatedUser = Security(require_auth)) -> UserResponse:
    if not api_auth.is_auth_enabled():
        return UserResponse(user_id=user.key_identifier, email="", name="Dev (login off)",
                            role=user.role, active=True, auth_enabled=False)
    if user.role == "service":
        return UserResponse(user_id=user.key_identifier, email="service@elarion.internal",
                            name="Service", role=user.role, active=True)
    db_user = await user_repository.get_user_by_id(user.key_identifier)
    if not db_user or not db_user.get("active", True):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive")
    return UserResponse(user_id=db_user["user_id"], email=db_user["email"], name=db_user.get("name"),
                        role=normalize_role(db_user["role"]), active=db_user["active"],
                        created_at=db_user.get("created_at"), updated_at=db_user.get("updated_at"))


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT, summary="Change Own Password")
async def change_password(body: ChangePasswordRequest,
                          user: AuthenticatedUser = Security(require_auth)) -> Response:
    if user.role == "service" or not api_auth.is_auth_enabled():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only a logged-in dashboard user can do this")
    if len(body.new_password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"The new password needs at least {MIN_PASSWORD_LENGTH} characters")
    if body.new_password == body.current_password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The new password must be different")
    db_user = await user_repository.get_user_by_id(user.key_identifier)
    if not db_user or not auth_service.verify_password(body.current_password, db_user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The current password is wrong")
    await user_repository.update_password(db_user["user_id"], auth_service.get_password_hash(body.new_password))
    await _audit("AUTH_PASSWORD_CHANGED", f"{user.role}:{user.key_identifier}", "Password changed")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
