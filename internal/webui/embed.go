package webui

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var rawFS embed.FS

// DistFS returns the embedded frontend build directory rooted at dist/.
func DistFS() fs.FS {
	sub, err := fs.Sub(rawFS, "dist")
	if err != nil {
		panic(err)
	}
	return sub
}
