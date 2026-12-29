package main

/*
#cgo CFLAGS: -x objective-c -fobjc-arc -mmacosx-version-min=13.0
#cgo LDFLAGS: -framework Cocoa -framework WebKit -mmacosx-version-min=13.0
#include <stdlib.h>
void runApp(const char *url);
void bringFront(void);
void showAlert(const char *msg);
*/
import "C"

import (
	"os"
	"os/exec"
)

func fatal(msg string)                   { C.showAlert(C.CString(msg)); os.Exit(1) }
func reveal(dir string)                  { exec.Command("/usr/bin/open", dir).Start() }
func focusWindow()                       { C.bringFront() }
func runWindow(_ *Server, url, _ string) { C.runApp(C.CString(url)) }
