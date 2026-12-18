//go:build !commercial_legacy_test

package main

import (
    "errors"
    "net/http"
    "os"
    "regexp"
    "strings"
    "time"

    "github.com/pocketbase/pocketbase/apis"
    "github.com/pocketbase/pocketbase/core"
)

var hostPattern = regexp.MustCompile("^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")

// Install before Start. OnServe runs before the listener serves requests.
// Wrap the final ServeMux, rather than a route middleware: ServeMux can
// otherwise clean or redirect a path before a route middleware sees it.
func installCommercialIngress(app core.App) {
    app.OnServe().BindFunc(func(e *core.ServeEvent) error {
        host:=os.Getenv("COMMERCIAL_INGRESS_HOST")
        if !hostPattern.MatchString(host) || strings.Contains(host,"..") {
            return errors.New("COMMERCIAL_INGRESS_HOST must be an exact lowercase hostname")
        }
        origins:=map[string]bool{}
        for _, raw:=range strings.Split(os.Getenv("COMMERCIAL_INGRESS_ORIGINS"),",") {
            origin:=strings.TrimSpace(raw)
            if !exactHTTPSOrigin(origin) { return errors.New("COMMERCIAL_INGRESS_ORIGINS requires exact HTTPS origins") }
            origins[origin]=true
        }
        // PocketBase's default wildcard CORS must not override this policy.
        e.Router.Unbind(apis.DefaultCorsMiddlewareId)
        if err:=e.Next(); err!=nil { return err }
        if e.Server.Handler==nil { return errors.New("PocketBase did not initialize its HTTP handler") }
        e.Server.Handler=commercialIngress(e.Server.Handler,host,origins)
        e.Server.ReadHeaderTimeout=5*time.Second
        e.Server.ReadTimeout=15*time.Second
        e.Server.WriteTimeout=30*time.Second
        e.Server.IdleTimeout=60*time.Second
        return nil
    })
}

func commercialIngress(next http.Handler, host string, origins map[string]bool) http.Handler {
    slots:=make(chan struct{},ingressSpec.Concurrency)
    return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request) {
        h:=w.Header()
        h.Set("Cache-Control","no-store")
        h.Set("X-Content-Type-Options","nosniff")
        h.Set("Vary","Origin")
        if r.Host!=host { http.NotFound(w,r); return }
        if len(r.Header.Values("Origin"))>1 { http.Error(w,"Forbidden",http.StatusForbidden); return }
        origin:=r.Header.Get("Origin")
        if origin!="" {
            if !origins[origin] { http.Error(w,"Forbidden",http.StatusForbidden); return }
            h.Set("Access-Control-Allow-Origin",origin)
        }
        if r.Method==http.MethodOptions {
            h.Set("Vary","Origin, Access-Control-Request-Method, Access-Control-Request-Headers")
            method:=r.Header.Get("Access-Control-Request-Method")
            if origin=="" || len(r.Header.Values("Access-Control-Request-Method"))!=1 ||
                !commercialPreflightAllowed(origin,origin,method,r.RequestURI,strings.Join(r.Header.Values("Access-Control-Request-Headers"),",")) {
                http.Error(w,"Forbidden",http.StatusForbidden); return
            }
            h.Set("Access-Control-Allow-Methods",method)
            h.Set("Access-Control-Allow-Headers",ingressAllowedHeaderDisplay())
            w.WriteHeader(http.StatusNoContent); return
        }
        if !commercialRouteAllowed(r.Method,r.RequestURI) { http.NotFound(w,r); return }
        if r.ContentLength>ingressSpec.BodyLimit { http.Error(w,"Request too large",http.StatusRequestEntityTooLarge); return }
        r.Body=http.MaxBytesReader(w,r.Body,ingressSpec.BodyLimit)
        select {
        case slots<-struct{}{}: defer func(){ <-slots }()
        default: h.Set("Retry-After","1"); http.Error(w,"Busy",http.StatusServiceUnavailable); return
        }
        next.ServeHTTP(w,r)
    })
}

func ingressAllowedHeaderDisplay() string {
    values:=make([]string,0,len(ingressSpec.Headers))
    for _, name:=range ingressSpec.Headers { values=append(values,http.CanonicalHeaderKey(name)) }
    return strings.Join(values,", ")
}
