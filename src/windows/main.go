// Rollo, a Windows launcher for a single, offline document.
package main

import (
	"bytes"
	_ "embed"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

//go:embed Rollo.html
var page []byte

func fatal() {
	msg, _ := syscall.UTF16PtrFromString("Could not open Rollo. Check your Local AppData folder and browser, or open Rollo.html directly.")
	title, _ := syscall.UTF16PtrFromString("Rollo")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), 16)
	os.Exit(1)
}
func main() {
	dir, err := os.UserCacheDir()
	if err != nil {
		fatal()
	}
	dir = filepath.Join(dir, "XeroRollover", "Rollo")
	if os.MkdirAll(dir, 0700) != nil {
		fatal()
	}
	path := filepath.Join(dir, "Rollo.html")
	old, _ := os.ReadFile(path)
	if !bytes.Equal(old, page) {
		f, e := os.CreateTemp(dir, "update-*.tmp")
		if e != nil {
			fatal()
		}
		_, e = f.Write(page)
		closeErr := f.Close()
		if e != nil || closeErr != nil || os.Rename(f.Name(), path) != nil {
			os.Remove(f.Name())
			fatal()
		}
	}
	u := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(path)}
	for _, base := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		root := os.Getenv(base)
		if !filepath.IsAbs(root) {
			continue
		}
		edge := filepath.Join(root, "Microsoft", "Edge", "Application", "msedge.exe")
		if _, err := os.Stat(edge); err == nil {
			if exec.Command(edge, "--app="+u.String()).Start() == nil {
				return
			}
		}
	}
	file, _ := syscall.UTF16PtrFromString(path)
	ret, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, 0, uintptr(unsafe.Pointer(file)), 0, 0, 1)
	if ret <= 32 {
		fatal()
	}
}
