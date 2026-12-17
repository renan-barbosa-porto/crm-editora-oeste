package main

import (
    "encoding/json"
    "net/http"
    "net/http/httptest"
    "os"
    "testing"
)

func TestSharedIngressCases(t *testing.T) {
    b,err:=os.ReadFile("ingress_cases.json"); if err!=nil {t.Fatal(err)}
    var cases [][]any
    if err=json.Unmarshal(b,&cases); err!=nil {t.Fatal(err)}
    for _,c:=range cases {
        if got:=commercialRouteAllowed(c[0].(string),c[1].(string)); got!=c[2].(bool) {
            t.Errorf("%s %s: got %v",c[0],c[1],got)
        }
    }
}
func TestIngressBeforeMux(t *testing.T) {
    next:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){ w.WriteHeader(201) })
    h:=commercialIngress(next,"commercial.example.test",map[string]bool{"https://crm.example.test":true})
    for _,tc:=range []struct{method,path,host,origin,requested string; want int}{
        {"GET","/api/commercial/v1/quotes","commercial.example.test","","",201},
        {"GET","/api/commercial/v1/quotes/../../collections","commercial.example.test","","",404},
        {"GET","/api/commercial/v1/quotes%2f..","commercial.example.test","","",404},
        {"GET","/_/","commercial.example.test","","",404},
        {"GET","/api/commercial/v1/quotes","other.example.test","","",404},
        {"GET","/api/commercial/v1/quotes","commercial.example.test","https://evil.example.test","",403},
        {"OPTIONS","/api/commercial/v1/quotes","commercial.example.test","https://crm.example.test","POST",204},
        {"OPTIONS","/api/collections","commercial.example.test","https://crm.example.test","GET",403},
    } {
        r:=httptest.NewRequest(tc.method,tc.path,nil);r.Host=tc.host
        if tc.origin!="" {r.Header.Set("Origin",tc.origin)}
        if tc.requested!="" {r.Header.Set("Access-Control-Request-Method",tc.requested)}
        w:=httptest.NewRecorder();h.ServeHTTP(w,r)
        if w.Code!=tc.want {t.Errorf("%s %s: got %d want %d",tc.method,tc.path,w.Code,tc.want)}
    }
}
