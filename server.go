package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed web
var web embed.FS

const (
	appID      = "paike-desktop"
	cookieName = "paike_key"
	port       = 47815
	maxBody    = 64 << 20
	keepDaily  = 30
)

// Server 只接受本機、且帶有啟動時產生的金鑰的連線。
type Server struct {
	dir, key, host, id string
	mu                 sync.Mutex
	live               atomic.Int32
	lastLive           atomic.Int64
	seen               atomic.Bool
	focus              func()
	reveal             func(string)
	password           string // 有值代表伺服器模式（Docker），需要登入
	loginMu            sync.Mutex
}

var badName = regexp.MustCompile(`[<>:"/\\|?*\x00-\x1f\x7f]`)
var reserved = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$`)

type httpErr struct {
	code int
	msg  string
}

func (e httpErr) Error() string { return e.msg }

func checkName(n string) error {
	switch {
	case strings.TrimSpace(n) == "":
		return httpErr{400, "請輸入課表名稱。"}
	case len([]rune(n)) > 60 || len(n) > 200:
		return httpErr{400, "課表名稱太長，請縮短到 60 個字以內。"}
	case badName.MatchString(n) || reserved.MatchString(n) || strings.HasPrefix(n, ".") || strings.HasSuffix(n, ".") || n != strings.TrimSpace(n):
		return httpErr{400, `課表名稱不能使用 \ / : * ? " < > | 這些符號，也不能以句點開頭或結尾。`}
	}
	return nil
}

func newServer(dir string) (*Server, error) {
	for _, d := range []string{"課表資料", "備份", "過去授課"} {
		if err := os.MkdirAll(filepath.Join(dir, d), 0o700); err != nil {
			return nil, err
		}
	}
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	sum := sha256.Sum256([]byte(dir))
	return &Server{dir: dir, key: hex.EncodeToString(b), id: appID + ":" + hex.EncodeToString(sum[:8]), focus: func() {}, reveal: func(string) {}}, nil
}

func (s *Server) path(name string) string { return filepath.Join(s.dir, "課表資料", name+".json") }

func stampOf(p string) (string, error) {
	i, err := os.Stat(p)
	if err != nil {
		return "", err
	}
	return strconv.FormatInt(i.ModTime().UnixNano(), 36) + "-" + strconv.FormatInt(i.Size(), 36), nil
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

// writeAtomic 先寫暫存檔再換名，中途斷電也不會留下寫到一半的課表。
func writeAtomic(p string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(p), ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.Write(b); err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), p)
}

// backup 在每天第一次修改前留下前一版，每份課表最多保留 30 天份。
func (s *Server) backup(name string) error {
	d := filepath.Join(s.dir, "備份", name)
	to := filepath.Join(d, time.Now().Format("2006-01-02")+".json")
	if exists(to) {
		return nil
	}
	b, err := os.ReadFile(s.path(name))
	if err != nil {
		return err
	}
	if err := os.MkdirAll(d, 0o700); err != nil {
		return err
	}
	if err := writeAtomic(to, b); err != nil {
		return err
	}
	old, _ := filepath.Glob(filepath.Join(globEscape(d), "????-??-??.json"))
	sort.Strings(old)
	for len(old) > keepDaily {
		os.Remove(old[0])
		old = old[1:]
	}
	return nil
}

func globEscape(p string) string {
	if os.PathSeparator == '\\' { // Windows 的 Glob 不支援跳脫，但路徑裡的 [ 很少見
		return p
	}
	return regexp.MustCompile(`[\[\]*?\\]`).ReplaceAllString(p, `\$0`)
}

func (s *Server) list() ([]map[string]any, error) {
	es, err := os.ReadDir(filepath.Join(s.dir, "課表資料"))
	if err != nil {
		return nil, err
	}
	out := []map[string]any{}
	for _, e := range es {
		n, ok := strings.CutSuffix(e.Name(), ".json")
		if !ok || strings.HasPrefix(n, ".") || e.IsDir() {
			continue
		}
		if i, err := e.Info(); err == nil {
			out = append(out, map[string]any{"name": n, "time": i.ModTime().UnixMilli()})
		}
	}
	sort.SliceStable(out, func(a, b int) bool { return out[a]["time"].(int64) > out[b]["time"].(int64) })
	return out, nil
}

func (s *Server) file(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	name := q.Get("name")
	if err := checkName(name); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.path(name)
	switch r.Method {
	case "GET":
		b, err := os.ReadFile(p)
		if errors.Is(err, fs.ErrNotExist) {
			return httpErr{404, "找不到這份課表，可能已改名或刪除。"}
		} else if err != nil {
			return err
		}
		st, err := stampOf(p)
		if err != nil {
			return err
		}
		w.Header().Set("X-Stamp", st)
		w.Header().Set("Content-Type", "application/json")
		_, err = w.Write(b)
		return err
	case "PUT":
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
		if err != nil {
			return err
		}
		if len(b) == 0 || b[0] != '{' || !json.Valid(b) {
			return httpErr{400, "課表內容不完整，沒有存檔。"}
		}
		if q.Get("create") != "" {
			if exists(p) {
				return httpErr{400, "已經有同名的課表，請換一個名稱。"}
			}
		} else if exists(p) {
			if want := q.Get("stamp"); want != "" {
				if now, err := stampOf(p); err != nil {
					return err
				} else if now != want {
					return httpErr{409, "另一個視窗已修改這份課表。"}
				}
			}
			if err := s.backup(name); err != nil {
				return err
			}
		}
		if err := writeAtomic(p, b); err != nil {
			return err
		}
		st, err := stampOf(p)
		if err != nil {
			return err
		}
		w.Header().Set("X-Stamp", st)
		return nil
	case "DELETE":
		d := filepath.Join(s.dir, "備份", "已刪除")
		if err := os.MkdirAll(d, 0o700); err != nil {
			return err
		}
		return os.Rename(p, filepath.Join(d, name+"_"+time.Now().Format("20060102-150405.000")+".json"))
	}
	return httpErr{405, "不支援的操作。"}
}

func (s *Server) rename(r *http.Request) error {
	from, to := r.URL.Query().Get("from"), r.URL.Query().Get("to")
	if err := errors.Join(checkName(from), checkName(to)); err != nil {
		return httpErr{400, err.Error()}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if a, err := os.Stat(s.path(from)); err != nil {
		return httpErr{404, "找不到這份課表，可能已改名或刪除。"}
	} else if b, err := os.Stat(s.path(to)); err == nil && !os.SameFile(a, b) {
		return httpErr{400, "已經有同名的課表，請換一個名稱。"}
	}
	return os.Rename(s.path(from), s.path(to))
}

func (s *Server) past(w http.ResponseWriter, r *http.Request) error {
	root, err := os.OpenRoot(filepath.Join(s.dir, "過去授課")) // OpenRoot 保證不會讀到資料夾以外
	if err != nil {
		return err
	}
	defer root.Close()
	if p := r.URL.Query().Get("path"); p != "" {
		f, err := root.Open(filepath.FromSlash(p))
		if err != nil {
			return httpErr{404, "找不到檔案。"}
		}
		defer f.Close()
		w.Header().Set("Content-Type", "application/octet-stream")
		_, err = io.Copy(w, f)
		return err
	}
	out := []map[string]string{}
	err = fs.WalkDir(root.FS(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if strings.Count(p, "/") > 3 {
				return fs.SkipDir
			}
			return nil
		}
		if d.Type().IsRegular() && len(out) < 2000 {
			out = append(out, map[string]string{"name": d.Name(), "path": p})
		}
		return nil
	})
	if err != nil {
		return err
	}
	return json.NewEncoder(w).Encode(out)
}

// alive 是畫面與程式之間的長連線；全部中斷代表視窗已關閉。
func (s *Server) alive(w http.ResponseWriter, r *http.Request) error {
	s.live.Add(1)
	s.seen.Store(true)
	defer func() { s.lastLive.Store(time.Now().UnixNano()); s.live.Add(-1) }()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	c := http.NewResponseController(w)
	for {
		if _, err := fmt.Fprint(w, ": ok\n\n"); err != nil || c.Flush() != nil {
			return nil
		}
		select {
		case <-r.Context().Done():
			return nil
		case <-time.After(15 * time.Second):
		}
	}
}

func (s *Server) api(w http.ResponseWriter, r *http.Request) error {
	switch r.Method + " " + strings.TrimPrefix(r.URL.Path, "/api/") {
	case "GET list":
		l, err := s.list()
		if err != nil {
			return err
		}
		return json.NewEncoder(w).Encode(l)
	case "GET file", "PUT file", "DELETE file":
		return s.file(w, r)
	case "POST rename":
		return s.rename(r)
	case "GET past":
		return s.past(w, r)
	case "GET alive":
		return s.alive(w, r)
	case "POST reveal":
		d := s.dir
		if r.URL.Query().Get("what") == "past" {
			d = filepath.Join(d, "過去授課")
		}
		s.reveal(d)
		return nil
	}
	return httpErr{404, "沒有這個功能。"}
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if s.password == "" && r.Host != s.host { // 擋掉以其他網域名稱指向本機的網頁
		http.Error(w, "forbidden", 403)
		return
	}
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "no-referrer")
	if r.URL.Path == "/ping" { // 供重複開啟時辨認；只回報識別碼並把視窗帶到前面
		if r.Method == "POST" {
			s.focus()
		}
		io.WriteString(w, s.id)
		return
	}
	if s.password != "" && r.URL.Path == "/health" {
		io.WriteString(w, "ok")
		return
	}
	if r.URL.Path == "/start" && r.URL.Query().Get("k") == s.key {
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: s.key, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
		// 用網頁自己跳轉，第一個請求才會帶上 SameSite=Strict 的 cookie
		h.Set("Content-Type", "text/html; charset=utf-8")
		io.WriteString(w, `<!doctype html><meta http-equiv="refresh" content="0;url=/">`)
		return
	}
	if c, err := r.Cookie(cookieName); err != nil || subtle.ConstantTimeCompare([]byte(c.Value), []byte(s.key)) != 1 {
		if s.password != "" {
			s.login(w, r)
			return
		}
		http.Error(w, "請從排課系統程式開啟。", 403)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/api/") {
		h.Set("Cache-Control", "no-store")
		if err := s.api(w, r); err != nil {
			var e httpErr
			if errors.As(err, &e) {
				http.Error(w, e.msg, e.code)
			} else {
				http.Error(w, "無法讀寫資料："+err.Error(), 500)
			}
		}
		return
	}
	h.Set("Cache-Control", "no-cache")
	h.Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://api.github.com; form-action 'none'; base-uri 'none'")
	if r.URL.Path == "/" {
		b, _ := web.ReadFile("web/index.html")
		mode := "desktop"
		if s.password != "" {
			mode = "server"
		}
		h.Set("Content-Type", "text/html; charset=utf-8")
		w.Write(bytes.Replace(b, []byte("<html "), []byte(`<html data-mode="`+mode+`" `), 1))
		return
	}
	sub, _ := fs.Sub(web, "web")
	http.FileServerFS(sub).ServeHTTP(w, r)
}

const loginPage = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>排課系統 Course Scheduler</title>
<style>body{font:16px system-ui,sans-serif;background:#fcf7f3;color:#26211d;display:grid;place-items:center;min-height:100vh;margin:0}form{background:#fff;padding:2rem;border-radius:18px;box-shadow:0 6px 20px #3a1e0a1a;width:min(320px,84vw)}h1{font-size:1.3rem;color:#b84d0b}input,button{font:inherit;width:100%;box-sizing:border-box;padding:.6rem;border-radius:10px;border:1px solid #e3b190;margin-top:.7rem}button{background:#c2510c;color:#fff;border:0;font-weight:600}p{color:#a92b20}</style>
<form method="post" action="/"><h1>排課系統</h1><label>密碼 Password<input type="password" name="p" autofocus required autocomplete="current-password"></label>%s<button>登入 Sign in</button></form></html>`

// login 一次只處理一個嘗試，密碼錯誤會停一秒，減慢猜測速度。
func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'")
	w.Header().Set("Cache-Control", "no-store")
	if strings.HasPrefix(r.URL.Path, "/api/") {
		http.Error(w, "請重新登入。", 403)
		return
	}
	msg := ""
	if r.Method == "POST" {
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		s.loginMu.Lock()
		a, b := sha256.Sum256([]byte(r.PostFormValue("p"))), sha256.Sum256([]byte(s.password))
		ok := subtle.ConstantTimeCompare(a[:], b[:]) == 1
		if !ok {
			time.Sleep(time.Second)
		}
		s.loginMu.Unlock()
		if ok {
			http.SetCookie(w, &http.Cookie{Name: cookieName, Value: s.key, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"})
			http.Redirect(w, r, "/", http.StatusSeeOther)
			return
		}
		msg = "<p>密碼不正確。Wrong password.</p>"
	}
	io.WriteString(w, strings.Replace(loginPage, "%s", msg, 1))
}

// serve 是 Docker 用的伺服器模式。
func (s *Server) serve(addr string) error {
	if s.password == "" {
		b := make([]byte, 9)
		rand.Read(b)
		s.password = hex.EncodeToString(b)
		fmt.Printf("沒有設定 PAIKE_PASSWORD，這次啟動的密碼是：%s\n", s.password)
	}
	fmt.Println("排課系統已啟動：" + addr)
	return (&http.Server{Addr: addr, Handler: s, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}).ListenAndServe()
}

// start 開始服務並回傳起始網址；already 為 true 代表程式已經開著。
func (s *Server) start() (url string, already bool, err error) {
	addr := fmt.Sprintf("127.0.0.1:%d", port)
	l, err := net.Listen("tcp", addr)
	if err != nil {
		c := http.Client{Timeout: 2 * time.Second}
		if r, e := c.Post("http://"+addr+"/ping", "", nil); e == nil {
			b, _ := io.ReadAll(io.LimitReader(r.Body, 200))
			r.Body.Close()
			if string(b) == s.id {
				return "", true, nil
			}
		}
		if l, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
			return "", false, err
		}
	}
	s.host = l.Addr().String()
	go (&http.Server{Handler: s, ReadHeaderTimeout: 10 * time.Second}).Serve(l)
	return "http://" + s.host + "/start?k=" + s.key, false, nil
}

// waitClosed 等到畫面全部關閉為止。
func (s *Server) waitClosed(windowGone <-chan struct{}) {
	begin := time.Now()
	gone := false
	for {
		select {
		case <-windowGone:
			gone, windowGone = true, nil
		case <-time.After(time.Second):
		}
		if s.live.Load() > 0 {
			continue
		}
		if s.seen.Load() {
			if time.Since(time.Unix(0, s.lastLive.Load())) > 6*time.Second {
				return
			}
		} else if gone && time.Since(begin) > 60*time.Second || time.Since(begin) > 5*time.Minute {
			return
		}
	}
}
