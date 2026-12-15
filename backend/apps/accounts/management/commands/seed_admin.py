"""Create the first Super Admin from env vars. Run once on first deploy:

    python manage.py seed_admin

Reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD / SEED_ADMIN_FULL_NAME
(or --email/--password/--full-name flags). Idempotent: refuses to overwrite
an existing account with the same email.
"""
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.management.base import BaseCommand, CommandError

User = get_user_model()


class Command(BaseCommand):
    help = "Create the first Super Admin from SEED_ADMIN_* env vars (run once on first deploy)."

    def add_arguments(self, parser):
        parser.add_argument("--email", default=os.environ.get("SEED_ADMIN_EMAIL", ""))
        parser.add_argument("--password", default=os.environ.get("SEED_ADMIN_PASSWORD", ""))
        parser.add_argument("--full-name", default=os.environ.get("SEED_ADMIN_FULL_NAME", "First Super Admin"))

    def handle(self, *args, **options):
        email = (options["email"] or "").strip()
        password = options["password"] or ""
        full_name = (options["full_name"] or "").strip() or "First Super Admin"
        if not email or not password:
            raise CommandError(
                "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD env vars (or --email/--password) are required."
            )
        email = User.objects.normalize_email(email)
        existing = User.objects.filter(email__iexact=email).first()
        if existing:
            self.stdout.write(self.style.WARNING(f"Admin {email} already exists (id={existing.pk}); nothing created."))
            return
        try:
            validate_password(password)
        except DjangoValidationError as exc:
            raise CommandError("Seed password rejected: " + " ".join(exc.messages))
        user = User.objects.create_superuser(email=email, password=password, full_name=full_name)
        self.stdout.write(self.style.SUCCESS(f"Super Admin created: {user.email} (id={user.pk}, role={user.role})"))
        self.stdout.write("Next: log in, enroll 2FA (QR setup), then remove SEED_ADMIN_* from the environment.")
