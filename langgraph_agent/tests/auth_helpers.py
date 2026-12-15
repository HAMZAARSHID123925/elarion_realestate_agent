"""P10-1: sign a test user in for every role guard at once (routes now use
require_coordinator / require_manager / require_admin, not only require_auth)."""
from app.api import auth


def sign_in(app, user) -> None:
    for name in ("require_auth", "require_viewer", "require_coordinator", "require_manager", "require_admin",
                 "require_manager_or_service", "require_admin_or_service"):
        app.dependency_overrides[getattr(auth, name)] = lambda: user
