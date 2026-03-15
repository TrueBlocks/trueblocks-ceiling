package main

import (
	"context"
	"embed"
	"fmt"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	db, err := NewDB()
	if err != nil {
		fmt.Println("Failed to open database:", err)
		return
	}
	defer db.Close()

	app := NewApp(db)

	width := 1280
	height := 800
	var savedX, savedY int
	hasPosition := false

	winState := app.LoadWindowState()
	if winState != nil {
		if winState.Width > 0 {
			width = winState.Width
		}
		if winState.Height > 0 {
			height = winState.Height
		}
		if winState.X != 0 || winState.Y != 0 {
			savedX = winState.X
			savedY = winState.Y
			hasPosition = true
		}
	}

	onDomReady := func(ctx context.Context) {
		if hasPosition {
			runtime.WindowSetPosition(ctx, savedX, savedY)
		}
		runtime.WindowShow(ctx)
	}

	err = wails.Run(&options.App{
		Title:       "Ceiling Planner",
		Width:       width,
		Height:      height,
		StartHidden: true,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 27, G: 38, B: 54, A: 1},
		OnStartup:        app.startup,
		OnDomReady:       onDomReady,
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		fmt.Println("Error:", err.Error())
	}
}
