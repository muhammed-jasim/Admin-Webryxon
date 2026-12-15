from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
)
from apps.core.views import DashboardStatsView, HealthCheckView, PingView, RootStatusView

urlpatterns = [
    path("", RootStatusView.as_view(), name="root-status"),
    path("api/", RootStatusView.as_view(), name="api-root"),
    path("admin/", admin.site.urls),
    path("api/ping/", PingView.as_view(), name="ping"),
    path("api/health/", HealthCheckView.as_view(), name="health-check"),
    path("api/v1/ping/", PingView.as_view(), name="ping-v1"),
    path("api/v1/health/", HealthCheckView.as_view(), name="health-check-v1"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path(
        "api/docs/",
        SpectacularSwaggerView.as_view(url_name="schema"),
        name="swagger-ui",
    ),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.products.urls")),
    path("api/v1/", include("apps.plans.urls")),
    path("api/v1/", include("apps.subscriptions.urls")),
    path("api/v1/dashboard/stats/", DashboardStatsView.as_view(), name="dashboard-stats"),
]
