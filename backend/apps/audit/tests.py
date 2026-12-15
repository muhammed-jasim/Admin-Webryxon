from django.core.exceptions import PermissionDenied
from django.test import TestCase

from apps.audit.models import AuditLog
from apps.audit.services import log_action


class AuditLogImmutabilityTests(TestCase):
    def test_entries_cannot_be_edited_or_deleted(self):
        entry = AuditLog.objects.create(action="auth.login", target_type="user", actor_email="a@b.com")
        with self.assertRaises(PermissionDenied):
            entry.action = "tampered"
            entry.save()
        with self.assertRaises(PermissionDenied):
            entry.delete()
        entry.refresh_from_db()
        self.assertEqual(entry.action, "auth.login")

    def test_log_action_strips_secrets(self):
        entry = log_action(
            action="auth.login",
            target_type="user",
            target_id="1",
            actor_email="a@b.com",
            after={"method": "password", "password": "nope", "token": "nope"},
        )
        self.assertEqual(entry.after, {"method": "password"})
