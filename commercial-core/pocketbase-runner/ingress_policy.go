package main

import (
    _ "embed"
    "encoding/json"
    "net/url"
    "regexp"
    "strconv"
    "strings"
)

// The embedded contract is also consumed by the Node reference and test suite.
// Route patterns use the common Go/JavaScript regular expression subset.
//go:embed ingress_contract.json
var ingressContractJSON []byte

type ingressRoute struct {
    Methods []string `json:"methods"`
    Pattern string `json:"pattern"`
    Pagination bool `json:"pagination"`
    re *regexp.Regexp
}
type ingressContract struct {
    BodyLimit int64 `json:"bodyLimit"`
    Concurrency int `json:"concurrency"`
    Headers []string `json:"headers"`
    Pagination map[string]uint64 `json:"pagination"`
    Routes []ingressRoute `json:"routes"`
}
var ingressSpec = loadIngressContract()
func loadIngressContract() ingressContract {
    var c ingressContract
    if err := json.Unmarshal(ingressContractJSON, &c); err != nil { panic(err) }
    if c.BodyLimit <= 0 || c.Concurrency <= 0 || len(c.Routes)==0 { panic("invalid ingress contract") }
    for i := range c.Routes { c.Routes[i].re = regexp.MustCompile(c.Routes[i].Pattern) }
    return c
}
func commercialRouteAllowed(method, raw string) bool {
    if !strings.HasPrefix(raw, "/") || strings.ContainsAny(raw, "%\\#\r\n\t ") ||
        strings.Contains(raw, "//") || strings.Contains(raw, "..") { return false }
    parts := strings.Split(raw, "?")
    if len(parts)>2 { return false }
    for _, route := range ingressSpec.Routes {
        match := false
        for _, m := range route.Methods { if method==m { match=true; break } }
        if !match || !route.re.MatchString(parts[0]) { continue }
        if len(parts)==1 { return true }
        if method!="GET" || !route.Pagination { return false }
        if parts[1]=="" { return true }
        seen:=map[string]bool{}
        for _, segment:=range strings.Split(parts[1],"&") {
            pair:=strings.SplitN(segment,"=",2)
            if len(pair)!=2 { return false }
            max,ok:=ingressSpec.Pagination[pair[0]]
            if !ok || seen[pair[0]] || pair[1]=="" { return false }
            for _, c:=range pair[1] { if c<'0' || c>'9' { return false } }
            n,err:=strconv.ParseUint(pair[1],10,64)
            if err!=nil || n<1 || n>max { return false }
            seen[pair[0]]=true
        }
        return true
    }
    return false
}
func exactHTTPSOrigin(origin string) bool {
    u,err:=url.Parse(origin)
    if err!=nil || u.Scheme!="https" || u.Host=="" || u.User!=nil || u.Path!="" ||
        u.RawQuery!="" || u.Fragment!="" || u.String()!=origin || u.Host!=strings.ToLower(u.Host) { return false }
    if u.Port()=="443" || strings.HasSuffix(u.Host,":") { return false }
    if p:=u.Port(); p!="" { n,err:=strconv.Atoi(p); if err!=nil || n<1 || n>65535 || strconv.Itoa(n)!=p {return false} }
    return true
}
func commercialPreflightAllowed(origin, expectedOrigin, method, target, headers string) bool {
    if !exactHTTPSOrigin(expectedOrigin) || origin!=expectedOrigin || !commercialRouteAllowed(method,target) { return false }
    for _, h:=range strings.Split(headers,",") {
        h=strings.ToLower(strings.TrimSpace(h))
        if h=="" {continue}
        ok:=false
        for _, allowed:=range ingressSpec.Headers { if h==allowed {ok=true;break} }
        if !ok {return false}
    }
    return true
}
