"""Auth endpoints: login (+lockout), 2FA, cookie refresh, invites, password flows.

No registration endpoint exists by design — admin accounts are created only
by seed_admin or by Super Admin invitation.
"""
from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from drf_spectacular.utils import extend_schema

from apps.audit.services import log_action
from apps.notifications.models import get_platform_setting

from . import services
from .authentication import AdminJWTAuthenticationScheme  # noqa: F401  (registers spectacular auth extension)
from .crypto import encrypt_secret
from .emails import send_invite_email, send_password_reset_email
from .models import AdminInvitation
from .permissions import IsSuperAdminRole
from .serializers import (
    Confirm2faResponseSerializer,
    Confirm2faSerializer,
    Disable2faSerializer,
    EmptySerializer,
    ForgotPasswordSerializer,
    InviteAcceptSerializer,
    InviteCreateResponseSerializer,
    InviteCreateSerializer,
    InviteVerifyResponseSerializer,
    LoginResponseSerializer,
    LoginSerializer,
    MeResponseSerializer,
    MeSerializer,
    MessageSerializer,
    PasswordChangeSerializer,
    RegenerateBackupCodesSerializer,
    ResetPasswordSerializer,
    Setup2faResponseSerializer,
    Status2faResponseSerializer,
    TokenResponseSerializer,
    UserSerializer,
    Verify2faSerializer,
)

User = get_user_model()


def _tokens_response(user, request, via="password"):
    access, refresh = services.issue_token_pair(user)
    response = Response({"access": access, "user": UserSerializer(user).data})
    services.set_refresh_cookie(response, refresh)
    return response


def _resolve_pre_auth(request):
    """Resolve the pre-auth token from the Bearer header. Returns (user, token)."""
    try:
        user, token = services.resolve_bearer(request)
    except TokenError as exc:
        raise AuthenticationFailed(str(exc) or "Invalid or expired token.")
    if user is None or token is None or token.get("auth_step") != services.AUTH_STEP_PRE:
        raise AuthenticationFailed("Two-factor verification required. Please log in again.")
    return user, token


def _resolve_full_or_pre(request):
    try:
        user, token = services.resolve_bearer(request)
    except TokenError as exc:
        raise AuthenticationFailed(str(exc) or "Invalid or expired token.")
    if user is None or token is None:
        raise AuthenticationFailed("Authentication required.")
    return user, token


def _check_second_factor(user, code="", backup_code=""):
    """Return 'totp' | 'backup' | None."""
    if code and services.verify_user_code(user, code):
        return "totp"
    if backup_code and services.consume_backup_code(user, backup_code):
        return "backup"
    return None


class LoginView(APIView):
    """POST /auth/login/ — password step. Issues tokens only when no 2FA gate applies."""
    serializer_class = LoginSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=LoginSerializer, responses={200: LoginResponseSerializer})
    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip()
        password = serializer.validated_data["password"]

        if services.ip_failure_count(request) >= settings.LOGIN_IP_MAX_FAILURES_PER_10_MIN:
            return Response(
                {"detail": "Too many failed attempts. Try again later."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        user = User.objects.filter(email__iexact=email).first()
        if user is not None and user.is_locked():
            services.record_login_attempt(request, email, user=user, success=False, reason="locked")
            log_action(
                actor=user, action="auth.login_failed", target_type="admin_user",
                target_id=str(user.pk), request=request, actor_email=email,
                after={"reason": "locked"},
            )
            return Response(
                {"detail": "Account temporarily locked due to repeated failed logins."},
                status=status.HTTP_423_LOCKED,
            )

        if user is None or not user.is_active or not user.check_password(password):
            services.register_failed_login(request, email, user=user, reason="bad_password")
            return Response(
                {"detail": "Invalid email or password."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        require_2fa = get_platform_setting().require_2fa
        if user.totp_enabled:
            services.record_login_attempt(request, email, user=user, success=False, reason="totp_pending")
            return Response({
                "requires_2fa": True,
                "pre_auth_token": services.make_pre_auth_token(user, "totp_required"),
            })
        if require_2fa:
            services.record_login_attempt(request, email, user=user, success=False, reason="setup_pending")
            return Response({
                "requires_setup": True,
                "pre_auth_token": services.make_pre_auth_token(user, "setup_required"),
            })

        services.register_successful_login(request, user, via="password")
        return _tokens_response(user, request)


class Verify2faView(APIView):
    """POST /auth/login/verify-2fa/ — completes a TOTP-gated login."""
    serializer_class = Verify2faSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=Verify2faSerializer, responses={200: LoginResponseSerializer})
    def post(self, request):
        serializer = Verify2faSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, _token = _resolve_pre_auth_from_body(serializer.validated_data["pre_auth_token"])
        if not user.totp_enabled:
            raise ValidationError({"detail": "Two-factor authentication is not enabled for this account."})
        if user.is_locked():
            return Response({"detail": "Account temporarily locked."}, status=status.HTTP_423_LOCKED)

        via = _check_second_factor(
            user,
            code=serializer.validated_data.get("code", ""),
            backup_code=serializer.validated_data.get("backup_code", ""),
        )
        if via is None:
            services.register_failed_login(request, user.email, user=user, reason="bad_2fa")
            return Response(
                {"detail": "Invalid two-factor code."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        services.register_successful_login(request, user, via=via)
        return _tokens_response(user, request, via=via)


def _resolve_pre_auth_from_body(raw_token):
    try:
        user, token = services.resolve_token_user(raw_token)
    except TokenError as exc:
        raise AuthenticationFailed(str(exc) or "Invalid or expired token.")
    if token.get("auth_step") != services.AUTH_STEP_PRE:
        raise AuthenticationFailed("Two-factor verification required. Please log in again.")
    return user, token


class Setup2faView(APIView):
    """POST /auth/2fa/setup/ — start enrollment (pre-auth forced setup or voluntary)."""
    serializer_class = EmptySerializer

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=EmptySerializer, responses={200: Setup2faResponseSerializer})
    def post(self, request):
        user, _token = _resolve_full_or_pre(request)
        if user.totp_enabled:
            raise ValidationError({"detail": "Two-factor authentication is already enabled."})
        secret = services.new_totp_secret()
        user.totp_secret_enc = encrypt_secret(secret)
        user.save(update_fields=["totp_secret_enc", "updated_at"])
        uri = services.provisioning_uri(user, secret)
        log_action(
            actor=user, action="2fa.setup_started", target_type="admin_user",
            target_id=str(user.pk), request=request,
        )
        return Response({
            "provisioning_uri": uri,
            "qr_png": services.qr_png_data_uri(uri),
            "secret_once": secret,
        })


class Confirm2faView(APIView):
    """POST /auth/2fa/confirm/ — finish enrollment; returns backup codes once."""
    serializer_class = Confirm2faSerializer

    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=Confirm2faSerializer, responses={200: Confirm2faResponseSerializer})
    def post(self, request):
        serializer = Confirm2faSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, token = _resolve_full_or_pre(request)
        secret = services.user_totp_secret(user)
        if not secret:
            raise ValidationError({"detail": "Start 2FA setup first."})
        if not services.verify_totp_code(secret, serializer.validated_data["code"]):
            raise ValidationError({"code": "Invalid code. Check your authenticator and try again."})

        user.totp_enabled = True
        user.totp_confirmed_at = timezone.now()
        user.save(update_fields=["totp_enabled", "totp_confirmed_at", "updated_at"])
        backup_codes = services.generate_backup_codes(user)
        log_action(
            actor=user, action="2fa.enabled", target_type="admin_user",
            target_id=str(user.pk), request=request,
            after={"backup_codes_issued": len(backup_codes)},
        )

        if token.get("auth_step") == services.AUTH_STEP_PRE:
            services.register_successful_login(request, user, via="totp_setup")
            response = _tokens_response(user, request, via="totp_setup")
            response.data["backup_codes"] = backup_codes
            return response
        return Response({"backup_codes": backup_codes, "totp_enabled": True})


class Status2faView(APIView):
    """GET /auth/2fa/status/ — self 2FA status for the Security screen."""
    serializer_class = EmptySerializer

    @extend_schema(request=EmptySerializer, responses={200: Status2faResponseSerializer})
    def get(self, request):
        user = request.user
        return Response({
            "enabled": user.totp_enabled,
            "confirmed_at": user.totp_confirmed_at.isoformat() if user.totp_confirmed_at else None,
            "backup_codes_remaining": services.remaining_backup_codes(user),
            "required_by_policy": get_platform_setting().require_2fa,
        })


class Disable2faView(APIView):
    """POST /auth/2fa/disable/ — self-service disable (blocked when policy requires 2FA)."""
    serializer_class = Disable2faSerializer

    @extend_schema(request=Disable2faSerializer, responses={200: MessageSerializer})
    def post(self, request):
        serializer = Disable2faSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if get_platform_setting().require_2fa:
            return Response(
                {"detail": "Two-factor authentication is required by policy. Ask a Super Admin to reset it."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not user.check_password(serializer.validated_data["password"]):
            raise ValidationError({"password": "Password is incorrect."})
        via = _check_second_factor(
            user,
            code=serializer.validated_data.get("code", ""),
            backup_code=serializer.validated_data.get("backup_code", ""),
        )
        if via is None:
            return Response({"detail": "Invalid two-factor code."}, status=status.HTTP_401_UNAUTHORIZED)
        user.totp_enabled = False
        user.totp_secret_enc = ""
        user.totp_confirmed_at = None
        user.save(update_fields=["totp_enabled", "totp_secret_enc", "totp_confirmed_at", "updated_at"])
        user.backup_codes.all().delete()
        log_action(
            actor=user, action="2fa.disabled", target_type="admin_user",
            target_id=str(user.pk), request=request, after={"via": via},
        )
        return Response({"detail": "Two-factor authentication disabled.", "totp_enabled": False})


class RegenerateBackupCodesView(APIView):
    """POST /auth/2fa/backup-codes/regenerate/ — invalidates old codes, returns new set once."""
    serializer_class = RegenerateBackupCodesSerializer

    @extend_schema(request=RegenerateBackupCodesSerializer, responses={200: Confirm2faResponseSerializer})
    def post(self, request):
        serializer = RegenerateBackupCodesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data["password"]):
            raise ValidationError({"password": "Password is incorrect."})
        via = _check_second_factor(
            user,
            code=serializer.validated_data.get("code", ""),
            backup_code=serializer.validated_data.get("backup_code", ""),
        )
        if via is None:
            return Response({"detail": "Invalid two-factor code."}, status=status.HTTP_401_UNAUTHORIZED)
        backup_codes = services.generate_backup_codes(user)
        log_action(
            actor=user, action="2fa.backup_codes_regenerated", target_type="admin_user",
            target_id=str(user.pk), request=request,
            after={"via": via, "backup_codes_issued": len(backup_codes)},
        )
        return Response({"backup_codes": backup_codes})


class RefreshView(APIView):
    """POST /auth/refresh/ — rotates the HttpOnly refresh cookie, returns new access token."""
    serializer_class = EmptySerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=EmptySerializer, responses={200: TokenResponseSerializer})
    def post(self, request):
        raw_refresh = request.COOKIES.get(settings.REFRESH_COOKIE_NAME, "")
        if not raw_refresh:
            return Response({"detail": "No refresh session."}, status=status.HTTP_401_UNAUTHORIZED)
        try:
            old_refresh = RefreshToken(raw_refresh)
            user_id = old_refresh.get("user_id")
            user = User.objects.filter(pk=user_id).first()
            if user is None or not user.is_active:
                raise TokenError("Invalid refresh user.")
            old_refresh.blacklist()
        except TokenError as exc:
            response = Response({"detail": str(exc) or "Session expired."}, status=status.HTTP_401_UNAUTHORIZED)
            return services.clear_refresh_cookie(response)

        access, new_refresh = services.issue_token_pair(user)
        response = Response({"access": access})
        return services.set_refresh_cookie(response, new_refresh)


class LogoutView(APIView):
    """POST /auth/logout/ — blacklists the refresh cookie and clears it."""
    serializer_class = EmptySerializer

    @extend_schema(request=EmptySerializer, responses={200: MessageSerializer})
    def post(self, request):
        raw_refresh = request.COOKIES.get(settings.REFRESH_COOKIE_NAME, "")
        if raw_refresh:
            try:
                RefreshToken(raw_refresh).blacklist()
            except TokenError:
                pass
        log_action(
            actor=request.user, action="auth.logout", target_type="admin_user",
            target_id=str(request.user.pk), request=request,
        )
        response = Response({"detail": "Logged out successfully."})
        return services.clear_refresh_cookie(response)


class MeView(APIView):
    """GET/PATCH /auth/me/ — profile and display preferences (ports ERP MeView)."""
    serializer_class = MeSerializer

    @extend_schema(request=MeSerializer, responses={200: MeResponseSerializer})
    def get(self, request):
        return Response({"user": UserSerializer(request.user).data})

    def patch(self, request):
        serializer = MeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = request.user
        update_fields = ["updated_at"]
        data = serializer.validated_data
        if "full_name" in data and str(data["full_name"]).strip():
            user.full_name = str(data["full_name"]).strip()[:120]
            update_fields.append("full_name")
        if "phone" in data:
            user.phone = str(data["phone"] or "").strip()[:30]
            update_fields.append("phone")
        if "display_preferences" in data:
            merged = dict(user.display_preferences or {})
            merged.update(data["display_preferences"] or {})
            user.display_preferences = merged
            update_fields.append("display_preferences")
        user.save(update_fields=update_fields)
        return Response({"user": UserSerializer(user).data})


class PasswordChangeView(APIView):
    """POST /auth/password/change/ — rotates credentials and the refresh session."""
    serializer_class = PasswordChangeSerializer

    @extend_schema(request=PasswordChangeSerializer, responses={200: TokenResponseSerializer})
    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.password_changed_at = timezone.now()
        user.save(update_fields=["password", "password_changed_at", "updated_at"])
        log_action(
            actor=user, action="auth.password_changed", target_type="admin_user",
            target_id=str(user.pk), request=request,
        )
        # Rotate the refresh session so other sessions' cookies die on next use.
        raw_refresh = request.COOKIES.get(settings.REFRESH_COOKIE_NAME, "")
        if raw_refresh:
            try:
                RefreshToken(raw_refresh).blacklist()
            except TokenError:
                pass
        return _tokens_response(user, request)


class ForgotPasswordView(APIView):
    """POST /auth/password/forgot/ — always generic 200 (no account enumeration)."""
    serializer_class = ForgotPasswordSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset"

    @extend_schema(request=ForgotPasswordSerializer, responses={200: MessageSerializer})
    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(email__iexact=serializer.validated_data["email"].strip(), is_active=True).first()
        if user is not None:
            send_password_reset_email(user)
        return Response(
            {"detail": "If that email is registered, a password reset link has been sent."}
        )


class ResetPasswordView(APIView):
    """POST /auth/password/reset/ — confirms a Django reset token."""
    serializer_class = ResetPasswordSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=ResetPasswordSerializer, responses={200: MessageSerializer})
    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        user.set_password(serializer.validated_data["new_password"])
        user.password_changed_at = timezone.now()
        user.failed_login_count = 0
        user.locked_until = None
        user.save(update_fields=[
            "password", "password_changed_at", "failed_login_count", "locked_until", "updated_at"
        ])
        log_action(
            actor=user, action="auth.password_reset", target_type="admin_user",
            target_id=str(user.pk), request=request,
        )
        response = Response({"detail": "Password updated successfully."})
        return services.clear_refresh_cookie(response)


class InviteCreateView(APIView):
    """POST /auth/invite/ — Super Admin invites a new admin (raw token only via email)."""
    serializer_class = InviteCreateSerializer

    permission_classes = [IsSuperAdminRole]

    @extend_schema(request=InviteCreateSerializer, responses={200: InviteCreateResponseSerializer})
    def post(self, request):
        serializer = InviteCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation, raw_token = services.create_invitation(
            email=serializer.validated_data["email"].strip(),
            role=serializer.validated_data["role"],
            invited_by=request.user,
        )
        send_invite_email(invitation, raw_token)
        log_action(
            actor=request.user, action="admin.invite", target_type="admin_invitation",
            target_id=str(invitation.pk), request=request,
            after={"email": invitation.email, "role": invitation.role},
        )
        return Response(
            {
                "id": invitation.pk,
                "email": invitation.email,
                "role": invitation.role,
                "status": invitation.status,
                "expires_at": invitation.expires_at.isoformat(),
            },
            status=status.HTTP_201_CREATED,
        )


class InviteVerifyView(APIView):
    """GET /auth/invite/verify/?token= — validates an invite link before signup form."""
    serializer_class = EmptySerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=EmptySerializer, responses={200: InviteVerifyResponseSerializer})
    def get(self, request):
        invitation = services.find_invitation_by_token(request.query_params.get("token", ""))
        if invitation is None or invitation.status != AdminInvitation.Status.PENDING:
            return Response({"detail": "This invitation is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"valid": True, "email": invitation.email, "role": invitation.role})


class InviteAcceptView(APIView):
    """POST /auth/invite/accept/ — one-time set-password for an invited admin."""
    serializer_class = InviteAcceptSerializer

    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    @extend_schema(request=InviteAcceptSerializer, responses={200: UserSerializer})
    def post(self, request):
        serializer = InviteAcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = services.find_invitation_by_token(serializer.validated_data["token"])
        if invitation is None or invitation.status != AdminInvitation.Status.PENDING:
            return Response({"detail": "This invitation is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        if User.objects.filter(email__iexact=invitation.email).exists():
            return Response({"detail": "An account with this email already exists."}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.create_user(
            email=invitation.email,
            password=serializer.validated_data["password"],
            full_name=serializer.validated_data["full_name"],
            role=invitation.role,
        )
        user.password_changed_at = timezone.now()
        user.save(update_fields=["password_changed_at", "updated_at"])
        invitation.status = AdminInvitation.Status.ACCEPTED
        invitation.accepted_at = timezone.now()
        invitation.accepted_by = user
        invitation.save(update_fields=["status", "accepted_at", "accepted_by", "updated_at"])
        log_action(
            actor=user, action="admin.invite_accepted", target_type="admin_user",
            target_id=str(user.pk), request=request,
            after={"email": user.email, "role": user.role, "invitation_id": invitation.pk},
        )
        return Response({"user": UserSerializer(user).data}, status=status.HTTP_201_CREATED)
