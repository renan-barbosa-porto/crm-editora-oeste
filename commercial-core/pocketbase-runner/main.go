// Comercial-only PocketBase entry point. No listener is added by this code.
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/dop251/goja"
	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/plugins/jsvm"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
)

func main() {
	// PocketBase JSVM $http.send uses http.DefaultClient. Never forward
	// Authorization or apikey through an HTTP redirect.
	http.DefaultClient.CheckRedirect = func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	}

	app := pocketbase.New()
	var hooksDir, migrationsDir string
	var hooksWatch, automigrate bool
	var hooksPool int
	app.RootCmd.PersistentFlags().StringVar(&hooksDir, "hooksDir", "", "JS hooks directory")
	app.RootCmd.PersistentFlags().BoolVar(&hooksWatch, "hooksWatch", false, "Watch JS hooks")
	app.RootCmd.PersistentFlags().IntVar(&hooksPool, "hooksPool", 15, "JS runtime pool size")
	app.RootCmd.PersistentFlags().StringVar(&migrationsDir, "migrationsDir", "", "JS migrations directory")
	app.RootCmd.PersistentFlags().BoolVar(&automigrate, "automigrate", false, "Generate migrations")
	app.RootCmd.ParseFlags(os.Args[1:])
	jsvm.MustRegister(app, jsvm.Config{
		OnInit: func(vm *goja.Runtime) {
			vm.Set("$commercialRunner", func() string { return "no-redirect-v1" })
		},
		MigrationsDir: migrationsDir, HooksDir: hooksDir,
		HooksWatch: hooksWatch, HooksPoolSize: hooksPool,
	})
	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{
		TemplateLang: migratecmd.TemplateLangJS, Automigrate: automigrate, Dir: migrationsDir,
	})
	installCommercialIngress(app)
	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}
