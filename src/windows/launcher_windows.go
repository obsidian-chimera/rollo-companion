// Rollo keeps the original local-file origin so existing deadlines survive upgrades.
package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"
	"time"
	"unsafe"
)

//go:embed Rollo.html
var page []byte

//go:embed clients.json
var clients []byte

func fatal(s string) {
	msg, _ := syscall.UTF16PtrFromString(s)
	title, _ := syscall.UTF16PtrFromString("Rollo")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), 16)
	os.Exit(1)
}
func openURL(s string) error {
	ptr, err := syscall.UTF16PtrFromString(s)
	if err != nil {
		return err
	}
	ret, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, 0, uintptr(unsafe.Pointer(ptr)), 0, 0, 1)
	if ret <= 32 {
		return errors.New("Cannot open default browser")
	}
	return nil
}
func main() {
	runtime.LockOSThread()
	dir, err := os.UserCacheDir()
	if err != nil {
		fatal("Cannot find local storage.")
	}
	dir = filepath.Join(dir, "XeroRollover", "Rollo")
	if os.MkdirAll(dir, 0700) != nil {
		fatal("Cannot create local storage.")
	}
	// Discard only the retired v0.5.0 updater credential, without reading it.
	_ = os.Remove(filepath.Join(dir, "github.tokens"))
	_ = os.Remove(filepath.Join(dir, "github.tokens.new"))
	updates := newUpdater(dir)
	// The portable launcher activates only a signed, newer, hash-matching build.
	if _, path := staged(updates.dir, releaseCert); path != "" {
		exe, _ := os.Executable()
		child := exec.Command(path)
		child.Env = append(os.Environ(), "ROLLO_LAUNCH_DIR="+filepath.Dir(exe))
		if child.Start() == nil {
			return
		}
	}
	// A second launch must not overwrite a newer refresh token with an old copy.
	name, _ := syscall.UTF16PtrFromString("Local\\XeroRollover.Rollo.Google." + installedVersion().Version)
	m, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("CreateMutexW").Call(0, 0, uintptr(unsafe.Pointer(name)))
	if m == 0 {
		fatal("Cannot initialise the app.")
	}
	defer syscall.CloseHandle(syscall.Handle(m))
	sessionFile := filepath.Join(dir, "bridge.bin")
	path := filepath.Join(dir, "Rollo.html")
	result, _, _ := syscall.NewLazyDLL("kernel32.dll").NewProc("WaitForSingleObject").Call(m, 0)
	if result == 258 {
		existing, err := os.ReadFile(sessionFile)
		if err != nil {
			fatal("Rollo is starting. Try again in a moment.")
		}
		decoded, err := protect(existing, true)
		if err != nil {
			fatal("Cannot read the running Rollo session. Close Rollo and retry.")
		}
		launch(path, string(decoded))
		return
	}
	if result != 0 && result != 128 {
		fatal("Cannot open the app.")
	}
	old, _ := os.ReadFile(path)
	if !bytes.Equal(old, page) {
		f, e := os.CreateTemp(dir, "update-*.tmp")
		if e != nil {
			fatal("Could not upgrade Rollo.")
		}
		_, e = f.Write(page)
		closeErr := f.Close()
		if e != nil || closeErr != nil || os.Rename(f.Name(), path) != nil {
			os.Remove(f.Name())
			fatal("Cannot write the latest Rollo page.")
		}
	}
	store := filepath.Join(dir, "google.tokens")
	acc, err := loadAccounts(store)
	if err != nil {
		fatal("Cannot unlock google.tokens for this Windows user. Move that file out of the Rollo folder and reconnect. Your local deadlines are separate.")
	}
	var config struct{ Desktop string }
	json.Unmarshal(clients, &config)
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		fatal("The Rollo local connector could not start.")
	}
	b := &bridge{updates: updates, vault: sessionVault(filepath.Join(dir, "cloud.tokens")), host: listener.Addr().String(), key: random(), client: config.Desktop, readSecret: func() (string, error) { return desktopSecret(dir, config.Desktop) }, open: openURL, accounts: acc, last: time.Now(), save: func(a map[string]account) error { return saveAccounts(store, a) }}
	server := &http.Server{Handler: b, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 250 * time.Second, IdleTimeout: 45 * time.Second}
	go server.Serve(listener)
	fragment := strconv.Itoa(listener.Addr().(*net.TCPAddr).Port) + "." + b.key
	encrypted, err := protect([]byte(fragment), false)
	if err != nil || os.WriteFile(sessionFile, encrypted, 0600) != nil {
		fatal("Could not save the running session for this Windows user.")
	}
	defer os.Remove(sessionFile)
	launch(path, fragment)
	for range time.Tick(time.Minute) {
		b.mu.Lock()
		idle := time.Since(b.last)
		b.mu.Unlock()
		if idle > 5*time.Minute {
			break
		}
	}
	server.Close()
}
func launch(path, fragment string) {
	u := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(path), Fragment: fragment}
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
	if openURL(u.String()) != nil {
		fatal("Could not launch Rollo. Check the default browser.")
	}
}

func desktopSecret(dir, client string) (string, error) {
	exe, _ := os.Executable()
	var secret string
	bases := []string{dir, filepath.Dir(exe)}
	if origin := os.Getenv("ROLLO_LAUNCH_DIR"); filepath.IsAbs(origin) {
		bases = append(bases, origin)
	}
	for _, base := range bases {
		if raw, err := os.ReadFile(filepath.Join(base, "rollo-desktop.json")); err == nil {
			var creds struct {
				Installed struct {
					ID     string `json:"client_id"`
					Secret string `json:"client_secret"`
				} `json:"installed"`
			}
			if json.Unmarshal(raw, &creds) != nil || creds.Installed.ID != client || creds.Installed.Secret == "" {
				return "", errors.New("Check rollo-desktop.json. Use the Rollo Windows Desktop OAuth JSON from Google.")
			}
			secret = creds.Installed.Secret
			break
		}
	}
	return secret, nil
}
func newUpdater(dir string) *updater {
	return &updater{dir: filepath.Join(dir, "updates"), der: releaseCert, client: &http.Client{Timeout: 75 * time.Second, CheckRedirect: releaseRedirect}}
}
