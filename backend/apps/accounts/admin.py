from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.accounts.models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("username", "email", "platform_role", "is_staff", "is_active", "date_joined")
    list_filter = ("platform_role", "is_staff", "is_active")
    fieldsets = (
        *(BaseUserAdmin.fieldsets or ()),
        ("Bloodstone Platform", {"fields": ("platform_role",)}),
    )
