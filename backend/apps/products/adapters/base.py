"""Adapter protocol every product integration must implement.

Adding a new Webryxon product = new adapter class + registry entry in
`adapters/__init__.py` + a Product row. Panel UI/services stay unchanged.
"""


class ProductUpstreamError(Exception):
    """Raised when a product's API is unreachable or returns an error."""

    def __init__(self, detail, status_code=502):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


class BaseProductAdapter:
    """Sync HTTP contract for product integrations (tenants = accounts)."""

    def __init__(self, product):
        self.product = product

    # -- connectivity ------------------------------------------------------ #
    def health_check(self):
        raise NotImplementedError

    # -- reads ------------------------------------------------------------- #
    def list_accounts(self, **filters):
        raise NotImplementedError

    def get_account(self, external_id):
        raise NotImplementedError

    # -- writes (write-through actions) ------------------------------------ #
    def change_plan(self, external_id, **payload):
        raise NotImplementedError

    def extend_trial(self, external_id, **payload):
        raise NotImplementedError

    def set_renewal(self, external_id, **payload):
        raise NotImplementedError

    def set_extra_users(self, external_id, **payload):
        raise NotImplementedError

    def suspend_account(self, external_id, **payload):
        raise NotImplementedError

    def reactivate_account(self, external_id, **payload):
        raise NotImplementedError

    # -- god-mode detail / updates (ERP platform Phase-1b+) ------------------- #
    def update_account(self, external_id, **payload):
        raise NotImplementedError

    def list_account_users(self, external_id, **filters):
        raise NotImplementedError

    def set_account_user_active(self, external_id, user_external_id, **payload):
        raise NotImplementedError

    def reset_account_user_password(self, external_id, user_external_id, **payload):
        raise NotImplementedError

    def update_plan(self, external_id, **payload):
        raise NotImplementedError
