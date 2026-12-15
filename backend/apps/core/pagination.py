from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """Consistent pagination supporting DataGrid page sizes via ?page_size= (ported from ERP)."""

    page_size = 25
    page_size_query_param = "page_size"
    max_page_size = 200
