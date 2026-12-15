"""Product adapter registry: one adapter class per adapter_key."""
from apps.products.adapters.base import BaseProductAdapter, ProductUpstreamError
from apps.products.adapters.erp import ERPAdapter

ADAPTERS = {
    "erp": ERPAdapter,
}


def get_adapter(product):
    cls = ADAPTERS.get((product.adapter_key or "").strip().lower())
    if cls is None:
        raise ProductUpstreamError(
            f"No adapter registered for adapter_key='{product.adapter_key}'.",
            status_code=400,
        )
    return cls(product)


__all__ = ["ADAPTERS", "BaseProductAdapter", "ERPAdapter", "ProductUpstreamError", "get_adapter"]
