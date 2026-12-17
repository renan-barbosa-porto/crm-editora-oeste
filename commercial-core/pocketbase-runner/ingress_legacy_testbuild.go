//go:build commercial_legacy_test

package main

import "github.com/pocketbase/pocketbase/core"

// Only for the historical isolated test harness that needs native admin APIs.
// Never build or distribute a runtime with this tag.
func installCommercialIngress(_ core.App) {}
