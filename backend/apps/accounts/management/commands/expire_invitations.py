"""Mark pending admin invitations past their expiry as expired. Run hourly via Render Cron."""
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import AdminInvitation
from apps.audit.services import log_action


class Command(BaseCommand):
    help = "Expire pending admin invitations whose expiry time has passed."

    def handle(self, *args, **options):
        now = timezone.now()
        stale = AdminInvitation.objects.filter(
            status=AdminInvitation.Status.PENDING, expires_at__lt=now
        )
        count = 0
        for invitation in stale:
            invitation.sync_expiry()
            count += 1
            log_action(
                actor=None,
                action="admin.invite_expired",
                target_type="admin_invitation",
                target_id=str(invitation.pk),
                actor_email=invitation.email,
                after={"email": invitation.email, "role": invitation.role},
                product_slug="",
            )
        self.stdout.write(self.style.SUCCESS(f"Expired {count} invitation(s)."))
