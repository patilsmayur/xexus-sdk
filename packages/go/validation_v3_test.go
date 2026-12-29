package xexus

import "testing"

func TestValidateIntentSyntax_V3(t *testing.T) {
	if len(UniversalModifiers) != 26 {
		t.Fatalf("expected 26 canonical modifiers, got %d", len(UniversalModifiers))
	}
	if len(ServiceNamespaces) != 29 {
		t.Fatalf("expected 29 service namespaces, got %d", len(ServiceNamespaces))
	}
	if len(SubIntents) != 4 {
		t.Fatalf("expected 4 fixed sub-intent parent verbs, got %d", len(SubIntents))
	}

	valid := []string{
		"get:protocols/catalog @cache",
		"call:xemail/send @safe @audit",
		"blob:put @safe",
		"auth:revoke @mfa",
		"cell:status",
		"call:vault/list_tables @polybatch",
		"call:vault/list_tables [+]",
		"sql:SELECT * FROM orders WHERE id = 1",
		"query:SELECT 1",
	}
	for _, s := range valid {
		if err := ValidateIntentSyntax(s); err != nil {
			t.Errorf("expected valid %q, got error: %v", s, err)
		}
	}

	invalid := []string{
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
	}
	for _, s := range invalid {
		if err := ValidateIntentSyntax(s); err == nil {
			t.Errorf("expected error for invalid %q, got nil", s)
		}
	}
}
