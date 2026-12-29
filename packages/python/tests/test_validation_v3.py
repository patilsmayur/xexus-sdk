import pytest
from xexus.validation import (
    UNIVERSAL_MODIFIERS,
    SERVICE_NAMESPACES,
    SUB_INTENTS,
    validate_intent_syntax,
    XexusValidationError,
    XexusModifierConflictError,
)


def test_catalog_counts():
    assert len(UNIVERSAL_MODIFIERS) == 26
    assert len(SERVICE_NAMESPACES) == 29
    assert len(SUB_INTENTS) == 4


@pytest.mark.parametrize("directive", [
    "get:protocols/catalog @cache",
    "call:xemail/send @safe @audit",
    "blob:put @safe",
    "auth:revoke @mfa",
    "cell:status",
    "call:vault/list_tables [+]",
    "sql:SELECT * FROM orders WHERE id = 1",
])
def test_valid_syntax(directive):
    validate_intent_syntax(directive)


@pytest.mark.parametrize("directive", [
    "",
    "   ",
    "xexus://call:app_auth/create_user @safe",
    "get:protocols/catalog mayur",
    "get:protocols/catalog @saef",
    "get:protocols/catalog @safe @safe",
    "get:protocols/catalog  @safe",
    " get:protocols/catalog @safe",
    "get:protocols/catalog @2fa @mfa",
    "get:protocols/catalog @raw @project",
    "call:vault/list_tables @polybatch [+]",
])
def test_invalid_syntax(directive):
    with pytest.raises((XexusValidationError, XexusModifierConflictError)):
        validate_intent_syntax(directive)
