// 排課系統桌面版：畫面在 web/，資料由本機程式存成檔案。
package main

import (
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	_ "time/tzdata"
)

func init() { runtime.LockOSThread() } // Mac 的視窗必須在主執行緒

func main() {
	if len(os.Args) == 2 && os.Args[1] == "-health" { // Docker 健康檢查
		if r, err := http.Get("http://127.0.0.1:8080/health"); err != nil || r.StatusCode != 200 {
			os.Exit(1)
		}
		return
	}
	base, err := os.UserConfigDir() // Windows：%AppData%；Mac：~/Library/Application Support；Linux：~/.config
	if err != nil && os.Getenv("PAIKE_DATA") == "" {
		fatal(err.Error())
	}
	dir := filepath.Join(base, "排課系統")
	if d := os.Getenv("PAIKE_DATA"); d != "" {
		dir = d
	}
	s, err := newServer(dir)
	if err != nil {
		fatal("無法建立資料夾：" + err.Error())
	}
	if len(os.Args) == 2 && os.Args[1] == "-serve" {
		s.password = os.Getenv("PAIKE_PASSWORD")
		fatal(s.serve(":8080").Error())
	}
	s.focus, s.reveal = focusWindow, reveal
	url, already, err := s.start()
	if err != nil {
		fatal("無法啟動：" + err.Error())
	}
	if already {
		return
	}
	runWindow(s, url, dir)
}
