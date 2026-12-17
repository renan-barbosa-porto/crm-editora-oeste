package main

// Offline candidate only. This policy is NOT installed as HTTP middleware.
// It must be reviewed and connected at the actual PocketBase entry point
// before it can protect any exposed service.
import (
    "net/url"
    "regexp"
    "strconv"
    "strings"
)
var (
    commercialKind = "(?:categories|items|templates|opportunities|quotes|revisions)"
    commercialID = "[a-z0-9]{15}"
    commercialUUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"
    listRoute = regexp.MustCompile("^/api/commercial/v1/"+commercialKind+"$")
    singleRoute = regexp.MustCompile("^/api/commercial/v1/"+commercialKind+"/"+commercialID+"$")
    pdfRoute = regexp.MustCompile("^/api/commercial/v1/revisions/"+commercialID+"/pdf$")
    chatRoute = regexp.MustCompile("^/api/commercial/v1/conversations/"+commercialUUID+"/quote-drafts$")
)

func commercialRouteAllowed(method, rawTarget string) bool {
    if !strings.HasPrefix(rawTarget, "/") || strings.ContainsAny(rawTarget, "%\\#") || strings.Contains(rawTarget, "//") || strings.Contains(rawTarget, "..") {
        return false
    }
    parts := strings.Split(rawTarget, "?")
    if len(parts) > 2 { return false }
    path := parts[0]
    isList := listRoute.MatchString(path)
    allowed := (method == "GET" && (isList || singleRoute.MatchString(path) || pdfRoute.MatchString(path))) ||
        (method == "POST" && (isList || chatRoute.MatchString(path)))
    if !allowed { return false }
    if len(parts) == 1 { return true }
    if method != "GET" || !isList { return false }

    // Match the reference JavaScript URLSearchParams contract while rejecting
    // percent-encoded targets (already denied above), duplicate/unknown keys,
    // signs, whitespace, and out-of-range integers.
    query := parts[1]
    if query == "" { return true }
    seen := make(map[string]bool)
    for _, segment := range strings.Split(query, "&") {
        pair := strings.SplitN(segment, "=", 2)
        key := pair[0]
        value := ""
        if len(pair) == 2 { value = pair[1] }
        if (key != "page" && key != "limit") || seen[key] || value == "" { return false }
        for _, c := range value { if c < '0' || c > '9' { return false } }
        n, err := strconv.ParseUint(value, 10, 64)
        if err != nil || n < 1 || n > 100000 || (key == "limit" && n > 50) { return false }
        seen[key] = true
    }
    return true
}

func exactHTTPSOrigin(origin string) bool {
    u, err := url.Parse(origin)
    return err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil &&
        u.Path == "" && u.RawQuery == "" && u.Fragment == "" && u.String() == origin
}

// commercialPreflightAllowed is an offline policy primitive, not a listener.
func commercialPreflightAllowed(origin, expectedOrigin, requestedMethod, target, requestedHeaders string) bool {
    if !exactHTTPSOrigin(expectedOrigin) || origin != expectedOrigin || !commercialRouteAllowed(requestedMethod, target) {
        return false
    }
    for _, h := range strings.Split(requestedHeaders, ",") {
        h = strings.ToLower(strings.TrimSpace(h))
        if h == "" { continue }
        if h != "authorization" && h != "content-type" && h != "idempotency-key" { return false }
    }
    return true
}
