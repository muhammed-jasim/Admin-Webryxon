"""Webryxon ERP adapter — wraps the ERP `/api/platform/v1/` API 1:1.

ERP auth (existing, `apps/business/views_platform.py` in the ERP repo):
`X-Platform-Api-Key` header (or Bearer), throttled, audit-logged server-side.
Cold starts on Render's free tier can take ~50s, so the default timeout is 60s
and one retry is made on connection errors.
"""
import json
import os

import requests

from apps.products.adapters.base import BaseProductAdapter, ProductUpstreamError


class ERPAdapter(BaseProductAdapter):
    def __init__(self, product):
        super().__init__(product)
        self.base_url = (product.base_url or "").rstrip("/")
        self.timeout = float(os.environ.get("ADAPTER_TIMEOUT_SECONDS", "60"))
        self.session = requests.Session()
        api_key = product.get_api_key()
        if api_key:
            self.session.headers.update({"X-Platform-Api-Key": api_key})

    # -- plumbing ---------------------------------------------------------- #
    def _url(self, path):
        return f"{self.base_url}/{path.lstrip('/')}"

    def _request(self, method, path, params=None, json_data=None):
        if not self.base_url:
            raise ProductUpstreamError(
                "Product base URL is not configured. Edit the product and set its API base URL.",
                status_code=400,
            )
        # Serialize dates/decimals safely (views pass DRF-validated date objects,
        # e.g. renewal_date from change-plan) instead of crashing in requests.
        body = json.dumps(json_data, default=str) if json_data is not None else None
        last_error = None
        for attempt in range(2):
            try:
                response = self.session.request(
                    method,
                    self._url(path),
                    params=params,
                    data=body,
                    headers={"Content-Type": "application/json"} if body is not None else None,
                    timeout=self.timeout,
                )
                break
            except requests.RequestException as exc:
                last_error = exc
                if attempt == 0:
                    continue
                raise ProductUpstreamError(
                    "Webryxon ERP is unreachable (server may be waking up). Try again in a minute."
                ) from exc
        else:  # pragma: no cover - loop always breaks or raises
            raise ProductUpstreamError("Webryxon ERP is unreachable.") from last_error

        if response.status_code == 401:
            raise ProductUpstreamError(
                "ERP rejected the API key (401). Check the product API key — it must match "
                "PLATFORM_ADMIN_API_KEY on the ERP service env.",
                status_code=401,
            )
        if response.status_code >= 400:
            detail = ""
            try:
                payload = response.json()
                if isinstance(payload, dict):
                    detail = str(payload.get("detail") or payload.get("message") or "")
                    if not detail:
                        first = next(iter(payload.values()), "")
                        detail = str(first[0] if isinstance(first, list) and first else first)
            except Exception:
                detail = (response.text or "")[:300]
            raise ProductUpstreamError(
                detail or f"ERP request failed ({response.status_code}).",
                status_code=response.status_code if response.status_code < 500 else 502,
            )
        try:
            return response.json()
        except Exception:
            return {}

    def _root_url(self):
        marker = "/api/platform/v1"
        if marker in self.base_url:
            return self.base_url.split(marker)[0]
        return self.base_url

    # -- connectivity ------------------------------------------------------ #
    def health_check(self):
        if not self.base_url:
            return False, "Base URL not configured."
        try:
            response = self.session.get(f"{self._root_url()}/api/health/", timeout=self.timeout)
        except requests.RequestException as exc:
            return False, f"ERP unreachable: {exc}"
        key_note = (
            "" if self.product.has_api_key
            else " Reachable, but no API key is configured yet — paste ERP's PLATFORM_ADMIN_API_KEY "
                 "into this product (Products → Edit) before syncing."
        )
        if response.status_code == 200:
            return True, f"ERP health endpoint responded 200.{key_note}"
        return False, f"ERP health endpoint returned {response.status_code}.{key_note}"

    # -- reads ------------------------------------------------------------- #
    def list_accounts(self, **filters):
        params = {k: v for k, v in filters.items() if v not in (None, "")}
        return self._request("GET", "accounts/", params=params)

    def get_account(self, external_id):
        return self._request("GET", f"accounts/{external_id}/")

    # -- writes ------------------------------------------------------------ #
    def _account_action(self, external_id, action, payload=None):
        return self._request("POST", f"accounts/{external_id}/{action}/", json_data=payload or {})

    def change_plan(self, external_id, **payload):
        return self._account_action(external_id, "change-plan", payload)

    def extend_trial(self, external_id, **payload):
        return self._account_action(external_id, "extend-trial", payload)

    def set_renewal(self, external_id, **payload):
        return self._account_action(external_id, "set-renewal", payload)

    def set_extra_users(self, external_id, **payload):
        return self._account_action(external_id, "set-extra-users", payload)

    def suspend_account(self, external_id, **payload):
        return self._account_action(external_id, "suspend", payload)

    def reactivate_account(self, external_id, **payload):
        return self._account_action(external_id, "reactivate", payload)

    # -- god-mode detail / updates ------------------------------------------- #
    def update_account(self, external_id, **payload):
        """PATCH company profile + owner fields; returns full account detail."""
        return self._request("PATCH", f"accounts/{external_id}/", json_data=payload)

    def list_account_users(self, external_id, **filters):
        params = {k: v for k, v in filters.items() if v not in (None, "")}
        return self._request("GET", f"accounts/{external_id}/users/", params=params)

    def set_account_user_active(self, external_id, user_external_id, **payload):
        return self._request(
            "POST",
            f"accounts/{external_id}/users/{user_external_id}/set-active/",
            json_data=payload,
        )

    def reset_account_user_password(self, external_id, user_external_id, **payload):
        return self._request(
            "POST",
            f"accounts/{external_id}/users/{user_external_id}/reset-password/",
            json_data=payload,
        )

    def update_plan(self, external_id, **payload):
        """PATCH one plan definition in ERP; returns the updated plan payload."""
        return self._request("PATCH", f"plans/{external_id}/", json_data=payload)
