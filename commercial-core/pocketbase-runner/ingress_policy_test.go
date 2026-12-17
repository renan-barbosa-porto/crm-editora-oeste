package main

import "testing"

func TestCommercialIngressAllowed(t *testing.T) {
    allowed := [][2]string{
        {"GET", "/api/commercial/v1/categories"},
        {"GET", "/api/commercial/v1/quotes?page=1&limit=50"},
        {"GET", "/api/commercial/v1/quotes/abcdefghijklmno"},
        {"GET", "/api/commercial/v1/revisions/abcdefghijklmno/pdf"},
        {"POST", "/api/commercial/v1/quotes"},
        {"POST", "/api/commercial/v1/conversations/11111111-1111-4111-8111-111111111111/quote-drafts"},
    }
    for _, tt := range allowed {
        if !commercialRouteAllowed(tt[0], tt[1]) { t.Errorf("should allow %s %s", tt[0], tt[1]) }
    }
}

func TestCommercialIngressRejects(t *testing.T) {
    denied := [][2]string{
        {"GET", "/_/"}, {"GET", "/api/collections"},
        {"POST", "/api/backups"},
        {"GET", "/api/commercial/v1/quotes?unknown=1"},
        {"GET", "/api/commercial/v1/quotes?limit=51"},
        {"GET", "/api/commercial/v1/quotes?page=1&page=2"},
        {"GET", "/api/commercial/v1/quotes?page=0"},
        {"GET", "/api/commercial/v1/quotes?page=+1"},
        {"GET", "/api/commercial/v1/quotes?page=%31"},
        {"GET", "/api/commercial/v1/quotes/../../api/collections"},
        {"GET", "/api/commercial/v1/quotes%2f..%2fapi%2fcollections"},
        {"GET", "/api/commercial/v1//quotes"},
        {"GET", "/api/commercial/v1/QUOTES"},
        {"POST", "/api/commercial/v1/quotes?page=1"},
        {"PUT", "/api/commercial/v1/quotes"},
        {"DELETE", "/api/commercial/v1/quotes/abcdefghijklmno"},
        {"GET", "/api/commercial/v1/revisions/abcdefghijklmno/pdf?download=1"},
    }
    for _, tt := range denied {
        if commercialRouteAllowed(tt[0], tt[1]) { t.Errorf("should deny %s %s", tt[0], tt[1]) }
    }
}

func TestCommercialIngressPreflight(t *testing.T) {
    origin := "https://crm-hml.example.test"
    target := "/api/commercial/v1/quotes"
    if !commercialPreflightAllowed(origin, origin, "POST", target, "Authorization, Content-Type, Idempotency-Key") {
        t.Fatal("expected allowed preflight")
    }
    denied := []struct{origin, method, path, headers string}{
        {"https://other.example.test", "POST", target, "authorization"},
        {"null", "POST", target, "authorization"},
        {origin, "DELETE", target, "authorization"},
        {origin, "POST", "/api/collections", "authorization"},
        {origin, "POST", target, "x-pb-superuser"},
    }
    for _, tt := range denied {
        if commercialPreflightAllowed(tt.origin, origin, tt.method, tt.path, tt.headers) {
            t.Errorf("preflight should deny %+v", tt)
        }
    }
}
