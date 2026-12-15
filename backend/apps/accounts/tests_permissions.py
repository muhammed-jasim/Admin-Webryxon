from types import SimpleNamespace

from django.test import TestCase

from apps.accounts.models import AdminUser
from apps.accounts.permissions import (
    IsAdminRole,
    IsSuperAdminRole,
    SupportReadOnlyMutationDenied,
)
from apps.accounts.tests_auth import STRONG


def fake_request(user, method="GET"):
    return SimpleNamespace(user=user, method=method)


class RolePermissionUnitTests(TestCase):
    def setUp(self):
        self.super_admin = AdminUser.objects.create_user(
            email="root@x.com", password=STRONG, full_name="Root", role=AdminUser.Role.SUPER_ADMIN
        )
        self.admin = AdminUser.objects.create_user(
            email="admin@x.com", password=STRONG, full_name="Admin", role=AdminUser.Role.ADMIN
        )
        self.support = AdminUser.objects.create_user(
            email="support@x.com", password=STRONG, full_name="Support", role=AdminUser.Role.SUPPORT
        )

    def test_is_super_admin_role(self):
        perm = IsSuperAdminRole()
        self.assertTrue(perm.has_permission(fake_request(self.super_admin), None))
        self.assertFalse(perm.has_permission(fake_request(self.admin), None))
        self.assertFalse(perm.has_permission(fake_request(self.support), None))

    def test_is_admin_role(self):
        perm = IsAdminRole()
        self.assertTrue(perm.has_permission(fake_request(self.super_admin), None))
        self.assertTrue(perm.has_permission(fake_request(self.admin), None))
        self.assertFalse(perm.has_permission(fake_request(self.support), None))

    def test_support_read_only(self):
        perm = SupportReadOnlyMutationDenied()
        self.assertTrue(perm.has_permission(fake_request(self.support, "GET"), None))
        self.assertFalse(perm.has_permission(fake_request(self.support, "POST"), None))
        self.assertFalse(perm.has_permission(fake_request(self.support, "DELETE"), None))
        self.assertTrue(perm.has_permission(fake_request(self.admin, "POST"), None))
        self.assertTrue(perm.has_permission(fake_request(self.super_admin, "DELETE"), None))

    def test_inactive_user_denied(self):
        self.super_admin.is_active = False
        self.assertFalse(IsSuperAdminRole().has_permission(fake_request(self.super_admin), None))
