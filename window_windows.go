package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

var (
	user32     = syscall.NewLazyDLL("user32.dll")
	advapi32   = syscall.NewLazyDLL("advapi32.dll")
	regGet     = advapi32.NewProc("RegGetValueW")
	messageBox = user32.NewProc("MessageBoxW")
	enumWin    = user32.NewProc("EnumWindows")
	getText    = user32.NewProc("GetWindowTextW")
	getClass   = user32.NewProc("GetClassNameW")
	isVisible  = user32.NewProc("IsWindowVisible")
	showWin    = user32.NewProc("ShowWindow")
	isIconic   = user32.NewProc("IsIconic")
	setFront   = user32.NewProc("SetForegroundWindow")
)

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func fatal(msg string) {
	messageBox.Call(0, uintptr(unsafe.Pointer(u16(msg))), uintptr(unsafe.Pointer(u16("排課系統"))), 0x10)
	os.Exit(1)
}

func reveal(dir string) { exec.Command("explorer.exe", dir).Start() }

// 視窗標題固定以這些字結尾（見 web/i18n.js 的「排課系統」）。
var titles = []string{"排課系統", "排课系统", "Course Scheduler", "Hệ thống xếp thời khóa biểu", "समय-सारणी प्रणाली"}

var focusCB = syscall.NewCallback(func(hwnd, _ uintptr) uintptr {
	if v, _, _ := isVisible.Call(hwnd); v == 0 {
		return 1
	}
	read := func(p *syscall.LazyProc) string {
		b := make([]uint16, 512)
		n, _, _ := p.Call(hwnd, uintptr(unsafe.Pointer(&b[0])), uintptr(len(b)))
		return syscall.UTF16ToString(b[:n])
	}
	if !strings.HasPrefix(read(getClass), "Chrome_WidgetWin") {
		return 1
	}
	t := read(getText)
	for _, x := range titles {
		if strings.HasSuffix(t, x) {
			if v, _, _ := isIconic.Call(hwnd); v != 0 {
				showWin.Call(hwnd, 9)
			}
			setFront.Call(hwnd)
			return 0
		}
	}
	return 1
})

func focusWindow() { enumWin.Call(focusCB, 0) }

func regPath(root uintptr, exe string) string {
	b := make([]uint16, 1024)
	n := uint32(len(b) * 2)
	r, _, _ := regGet.Call(root, uintptr(unsafe.Pointer(u16(`SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\`+exe))), 0, 0x2, 0, uintptr(unsafe.Pointer(&b[0])), uintptr(unsafe.Pointer(&n)))
	if r != 0 {
		return ""
	}
	return strings.Trim(syscall.UTF16ToString(b), `"`)
}

func browser() string {
	for _, x := range [][2]string{{"msedge.exe", `Microsoft\Edge\Application`}, {"chrome.exe", `Google\Chrome\Application`}} {
		c := []string{regPath(0x80000001, x[0]), regPath(0x80000002, x[0])}
		for _, e := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
			if d := os.Getenv(e); d != "" {
				c = append(c, filepath.Join(d, x[1], x[0]))
			}
		}
		for _, p := range c {
			if p != "" && exists(p) {
				return p
			}
		}
	}
	return ""
}

// runWindow 用 Windows 內建的 Edge 開一個沒有網址列的獨立視窗。
func runWindow(s *Server, url, dir string) {
	gone := make(chan struct{})
	if b := browser(); b != "" {
		c := exec.Command(b, browserArgs(url, filepath.Join(dir, "視窗設定"))...)
		if err := c.Start(); err != nil {
			fatal("無法開啟視窗：" + err.Error())
		}
		go func() { c.Wait(); close(gone) }()
	} else if err := exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start(); err != nil {
		fatal("找不到 Microsoft Edge 或 Chrome，請先安裝其中一種。")
	}
	s.waitClosed(gone)
}
