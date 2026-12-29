package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

func fatal(msg string) {
	fmt.Fprintln(os.Stderr, msg)
	if p, err := exec.LookPath("zenity"); err == nil && os.Getenv("DISPLAY")+os.Getenv("WAYLAND_DISPLAY") != "" {
		exec.Command(p, "--error", "--text="+msg).Run()
	}
	os.Exit(1)
}
func reveal(dir string) { exec.Command("xdg-open", dir).Start() }
func focusWindow() {
	if p, err := exec.LookPath("wmctrl"); err == nil {
		exec.Command(p, "-x", "-a", "paike").Run()
	}
}

// runWindow 優先用 Chrome、Edge 等開獨立視窗；都沒有就用預設瀏覽器。
func runWindow(s *Server, url, dir string) {
	gone := make(chan struct{})
	for _, b := range []string{"google-chrome", "google-chrome-stable", "microsoft-edge", "microsoft-edge-stable", "chromium", "chromium-browser", "brave-browser"} {
		if p, err := exec.LookPath(b); err == nil {
			// snap 版 Chromium 讀不到隱藏資料夾，因此設定放在家目錄的一般資料夾
			profile := filepath.Join(dir, "視窗設定")
			if q, _ := filepath.EvalSymlinks(p); filepath.Base(q) == "snap" {
				if h, err := os.UserHomeDir(); err == nil {
					profile = filepath.Join(h, "snap", "chromium", "common", "paike")
				}
			}
			c := exec.Command(p, append(browserArgs(url, profile), "--class=paike")...)
			if c.Start() == nil {
				go func() { c.Wait(); close(gone) }()
				s.waitClosed(gone)
				return
			}
		}
	}
	fmt.Println("請用瀏覽器開啟：" + url)
	if err := exec.Command("xdg-open", url).Start(); err != nil {
		fmt.Println("（沒有找到 xdg-open，請自行複製網址）")
	}
	s.waitClosed(gone)
}
