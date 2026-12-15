from django.test import TestCase

from apps.notifications.models import PlatformSetting, get_platform_setting


class PlatformSettingTests(TestCase):
    def test_get_solo_is_singleton(self):
        first = get_platform_setting()
        second = get_platform_setting()
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(PlatformSetting.objects.count(), 1)
        self.assertFalse(first.require_2fa)
