//go:build ignore

// 產生圖示：go run tools/icon.go <輸出資料夾>
package main

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
)

type shape struct{ x, y, w, h, r float64 }

func (s shape) in(x, y float64) bool {
	dx := math.Max(math.Max(s.x+s.r-x, x-(s.x+s.w-s.r)), 0)
	dy := math.Max(math.Max(s.y+s.r-y, y-(s.y+s.h-s.r)), 0)
	return x >= s.x && y >= s.y && x < s.x+s.w && y < s.y+s.h && dx*dx+dy*dy <= s.r*s.r
}

// 課表圖樣：左側節次欄加上高低錯落的課程方塊，座標以 100 為單位。
var blocks = []shape{{0, 0, 100, 16, 6}, {0, 24, 28, 34, 6}, {36, 24, 28, 18, 6}, {72, 24, 28, 50, 6}, {0, 66, 28, 34, 6}, {36, 50, 28, 50, 6}, {72, 82, 28, 18, 6}}

func draw(n int, f func(x, y float64) color.NRGBA) *image.NRGBA {
	m := image.NewNRGBA(image.Rect(0, 0, n, n))
	const k = 4
	for j := 0; j < n; j++ {
		for i := 0; i < n; i++ {
			var r, g, b, a float64
			for q := 0; q < k*k; q++ {
				c := f((float64(i)+(float64(q%k)+.5)/k)/float64(n)*100, (float64(j)+(float64(q/k)+.5)/k)/float64(n)*100)
				w := float64(c.A)
				r, g, b, a = r+float64(c.R)*w, g+float64(c.G)*w, b+float64(c.B)*w, a+w
			}
			if a > 0 {
				m.SetNRGBA(i, j, color.NRGBA{uint8(r/a + .5), uint8(g/a + .5), uint8(b/a + .5), uint8(a/(k*k) + .5)})
			}
		}
	}
	return m
}
func glyph(x, y, off, size float64) bool {
	for _, b := range blocks {
		if b.in((x-off)/size*100, (y-off)/size*100) {
			return true
		}
	}
	return false
}
func icon(n int, pad float64) *image.NRGBA {
	bg := shape{pad, pad, 100 - 2*pad, 100 - 2*pad, (100 - 2*pad) * .225}
	return draw(n, func(x, y float64) color.NRGBA {
		if !bg.in(x, y) {
			return color.NRGBA{}
		}
		if glyph(x, y, 27, 46) {
			return color.NRGBA{255, 255, 255, 255}
		}
		t := y / 100
		return color.NRGBA{uint8(232 - 48*t), uint8(110 - 40*t), uint8(30 - 20*t), 255}
	})
}
func enc(m image.Image) []byte { var b bytes.Buffer; png.Encode(&b, m); return b.Bytes() }

func main() {
	out := os.Args[1]
	w := func(n string, b []byte) {
		p := filepath.Join(out, n)
		os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, b, 0o644); err != nil {
			panic(err)
		}
	}
	w("logo.png", enc(draw(280, func(x, y float64) color.NRGBA {
		if glyph(x, y, 4, 92) {
			return color.NRGBA{194, 81, 12, 255}
		}
		return color.NRGBA{}
	})))
	w("icon.png", enc(icon(256, 2)))
	for _, s := range []int{16, 32, 128, 256, 512} {
		w(fmt.Sprintf("app.iconset/icon_%dx%d.png", s, s), enc(icon(s, 9)))
		w(fmt.Sprintf("app.iconset/icon_%dx%d@2x.png", s, s), enc(icon(s*2, 9)))
	}
	sizes := []int{16, 24, 32, 48, 64, 256}
	var h, body bytes.Buffer
	binary.Write(&h, binary.LittleEndian, []uint16{0, 1, uint16(len(sizes))})
	for _, s := range sizes {
		b := enc(icon(s, 2))
		h.Write([]byte{byte(s), byte(s), 0, 0})
		binary.Write(&h, binary.LittleEndian, []uint16{1, 32})
		binary.Write(&h, binary.LittleEndian, []uint32{uint32(len(b)), uint32(6 + 16*len(sizes) + body.Len())})
		body.Write(b)
	}
	w("app.ico", append(h.Bytes(), body.Bytes()...))
}
