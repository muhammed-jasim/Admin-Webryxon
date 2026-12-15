from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication


class AdminJWTAuthentication(JWTAuthentication):
    """JWTAuthentication that rejects pre-auth (2FA-pending) tokens.

    Full access tokens carry claim auth_step='full'; tokens issued after the
    password step of a 2FA login carry auth_step='pre_auth' and must only be
    usable on the verify/setup endpoints (which authenticate manually).
    """

    def get_validated_token(self, raw_token):
        token = super().get_validated_token(raw_token)
        if token.get("auth_step") == "pre_auth":
            raise AuthenticationFailed("Two-factor verification required. Please complete login verification.")
        return token


class AdminJWTAuthenticationScheme(OpenApiAuthenticationExtension):
    """Register AdminJWTAuthentication in OpenAPI as the BearerAuth scheme."""

    target = AdminJWTAuthentication
    name = "BearerAuth"

    def get_security_definition(self, auto_schema):
        return {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
        }
