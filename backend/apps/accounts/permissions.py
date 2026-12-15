from rest_framework import permissions
from rest_framework.permissions import BasePermission


def _active(user):
    return bool(user and user.is_authenticated and user.is_active)


class IsSuperAdminRole(BasePermission):
    """Super Admins only (invite admins, reset another admin's 2FA, API keys, settings)."""

    def has_permission(self, request, view):
        user = request.user
        return _active(user) and (user.role == user.Role.SUPER_ADMIN or user.is_superuser)


class IsAdminRole(BasePermission):
    """Super Admin or Admin (mutating business-data endpoints)."""

    def has_permission(self, request, view):
        user = request.user
        return _active(user) and user.role in (user.Role.SUPER_ADMIN, user.Role.ADMIN)


class SupportReadOnlyMutationDenied(BasePermission):
    """Support role may read (safe methods) but never mutate.

    Pair with IsAuthenticated (default) on viewsets where Support may read
    but only Admin+ may write. Final gate for super-only actions is
    IsSuperAdminRole applied per-action.
    """

    def has_permission(self, request, view):
        user = request.user
        if not _active(user):
            return False
        if request.method in permissions.SAFE_METHODS:
            return True
        return user.role != user.Role.SUPPORT
