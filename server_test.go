package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func setup(t *testing.T, pw string) (*Server, func(method, path, body string, opt ...string) (int, string, http.Header)) {
	s, err := newServer(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s.password, s.host = pw, "127.0.0.1:1"
	return s, func(method, path, body string, opt ...string) (int, string, http.Header) {
		r := httptest.NewRequest(method, "http://127.0.0.1:1"+path, strings.NewReader(body))
		if len(opt) == 0 {
			r.AddCookie(&http.Cookie{Name: cookieName, Value: s.key})
		} else if opt[0] == "host" {
			r.Host = "evil.example"
			r.AddCookie(&http.Cookie{Name: cookieName, Value: s.key})
		} else if opt[0] == "form" {
			r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		}
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		b, _ := io.ReadAll(w.Result().Body)
		return w.Code, string(b), w.Result().Header
	}
}
func want(t *testing.T, got, w int, what string) {
	t.Helper()
	if got != w {
		t.Errorf("%s：%d，應為 %d", what, got, w)
	}
}

func TestFiles(t *testing.T) {
	s, do := setup(t, "")
	n := url.QueryEscape("115-2 課表")
	c, _, h := do("PUT", "/api/file?create=1&name="+n, `{"a":1}`)
	want(t, c, 200, "建立")
	st := h.Get("X-Stamp")
	c, _, _ = do("PUT", "/api/file?create=1&name="+n, `{"a":2}`)
	want(t, c, 400, "同名")
	c, _, h = do("PUT", "/api/file?name="+n+"&stamp="+st, `{"a":22}`)
	want(t, c, 200, "存檔")
	c, _, _ = do("PUT", "/api/file?name="+n+"&stamp="+st, `{"a":3}`)
	want(t, c, 409, "衝突")
	c, _, _ = do("PUT", "/api/file?name="+n+"&stamp=", `{"a":33}`)
	want(t, c, 200, "覆蓋")
	c, _, _ = do("PUT", "/api/file?name="+n, `{"a":`)
	want(t, c, 400, "不完整")
	c, b, _ := do("GET", "/api/file?name="+n, "")
	if c != 200 || b != `{"a":33}` {
		t.Error(c, b)
	}
	if g, _ := filepath.Glob(filepath.Join(s.dir, "備份", "115-2 課表", "*.json")); len(g) != 1 {
		t.Error("備份", g)
	} else if b, _ := os.ReadFile(g[0]); string(b) != `{"a":1}` {
		t.Error("備份內容", string(b))
	}
	for _, x := range []string{"../x", "a/b", `a\b`, ".x", "x.", "CON", "nul.txt", " x", "", "a:b", strings.Repeat("長", 61)} {
		c, _, _ = do("PUT", "/api/file?create=1&name="+url.QueryEscape(x), `{}`)
		want(t, c, 400, "名稱 "+x)
	}
	do("PUT", "/api/file?create=1&name=B", `{}`)
	c, _, _ = do("POST", "/api/rename?from=B&to="+n, "")
	want(t, c, 400, "改名撞名")
	c, _, _ = do("POST", "/api/rename?from=B&to=C", "")
	want(t, c, 200, "改名")
	c, _, _ = do("DELETE", "/api/file?name=C", "")
	want(t, c, 200, "刪除")
	if g, _ := filepath.Glob(filepath.Join(s.dir, "備份", "已刪除", "C_*.json")); len(g) != 1 {
		t.Error("已刪除", g)
	}
	if _, b, _ := do("GET", "/api/list", ""); strings.Count(b, `"name"`) != 1 {
		t.Error(b)
	}
}

func TestAccess(t *testing.T) {
	s, do := setup(t, "")
	c, _, _ := do("GET", "/api/list", "", "none")
	want(t, c, 403, "沒有金鑰")
	c, _, _ = do("GET", "/api/list", "", "host")
	want(t, c, 403, "其他網域")
	c, _, _ = do("GET", "/start?k=bad", "", "none")
	want(t, c, 403, "錯誤金鑰")
	if c, b, _ := do("GET", "/", ""); c != 200 || !strings.Contains(b, `data-mode="desktop"`) {
		t.Error(c)
	}
	os.WriteFile(filepath.Join(s.dir, "秘密.txt"), []byte("x"), 0o600)
	os.WriteFile(filepath.Join(s.dir, "過去授課", "a.csv"), []byte("ok"), 0o600)
	os.Symlink(filepath.Join(s.dir, "秘密.txt"), filepath.Join(s.dir, "過去授課", "l.csv"))
	for _, p := range []string{"../秘密.txt", "/etc/hosts", "l.csv"} {
		c, _, _ = do("GET", "/api/past?path="+url.QueryEscape(p), "")
		want(t, c, 404, p)
	}
	if _, b, _ := do("GET", "/api/past?path=a.csv", ""); b != "ok" {
		t.Error(b)
	}
}

func TestLogin(t *testing.T) {
	_, do := setup(t, "secret")
	c, b, _ := do("GET", "/", "", "none")
	if c != 200 || !strings.Contains(b, `type="password"`) {
		t.Error(c)
	}
	c, _, _ = do("GET", "/api/list", "", "none")
	want(t, c, 403, "未登入")
	c, _, h := do("POST", "/", "p=wrong", "form")
	if c != 200 || h.Get("Set-Cookie") != "" {
		t.Error("錯誤密碼", c)
	}
	c, _, h = do("POST", "/", "p=secret", "form")
	if c != 303 || !strings.Contains(h.Get("Set-Cookie"), "HttpOnly") {
		t.Error("登入", c)
	}
	if _, b, _ := do("GET", "/", ""); !strings.Contains(b, `data-mode="server"`) {
		t.Error("模式")
	}
}
