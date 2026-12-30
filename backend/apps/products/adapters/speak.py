"""Webryxon Speak adapter — wraps the Speak `/api/platform/v1/` API 1:1.

Inherits the shared HTTP/retry/header plumbing from ERPAdapter so both
products follow the exact same `X-Platform-Api-Key` contract while surfacing
Speak-specific health check and error messages.
"""
import requests

from apps.products.adapters.base import ProductUpstreamError
from apps.products.adapters.erp import ERPAdapter


class SpeakAdapter(ERPAdapter):
    product_label = "Webryxon Speak"

    def _request(self, method, path, params=None, json_data=None):
        try:
            return super()._request(method, path, params=params, json_data=json_data)
        except ProductUpstreamError as exc:
            detail = (
                exc.detail
                .replace("Webryxon ERP", "Webryxon Speak")
                .replace("ERP rejected the API key", "Webryxon Speak rejected the API key")
                .replace("ERP service env", "Webryxon Speak service env")
                .replace("ERP request failed", "Webryxon Speak request failed")
            )
            raise ProductUpstreamError(detail, status_code=exc.status_code) from exc

    def health_check(self):
        if not self.base_url:
            return False, "Base URL not configured."
        try:
            response = self.session.get(f"{self._root_url()}/api/health/", timeout=self.timeout)
        except requests.RequestException as exc:
            return False, f"Webryxon Speak unreachable: {exc}"
        key_note = (
            ""
            if self.product.has_api_key
            else " Reachable, but no API key is configured yet — paste Speak's PLATFORM_ADMIN_API_KEY "
                 "into this product (Products → Edit) before syncing."
        )
        if response.status_code == 200:
            return True, f"Webryxon Speak health endpoint responded 200.{key_note}"
        return False, f"Webryxon Speak health endpoint returned {response.status_code}.{key_note}"
