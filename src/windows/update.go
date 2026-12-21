package main

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

//go:embed release.der
var releaseCert []byte

//go:embed version.json
var localVersion []byte

const gitAPI = "https://api.github.com/repos/obsidian-chimera/rollo-companion/"
const winAsset = "Rollo-Windows-x64.exe"
const maxPackage = 64 << 20

var badRelease = errors.New("Update could not be verified. Your installed version is unchanged.")
var validVersion = regexp.MustCompile(`^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$`)
var validHash = regexp.MustCompile("^[a-f0-9]{64}$")

type releaseInfo struct {
	Format, App, Channel, Version string
	AndroidCode                   int
	SHA256                        map[string]string
}

func installedVersion() releaseInfo {
	var v releaseInfo
	if json.Unmarshal(localVersion, &v) != nil || !validVersion.MatchString(v.Version) {
		panic("invalid embedded build information")
	}
	return v
}
func newer(next, previous releaseInfo) bool {
	if next.AndroidCode <= previous.AndroidCode || !validVersion.MatchString(next.Version) {
		return false
	}
	a, b := strings.Split(next.Version, "."), strings.Split(previous.Version, ".")
	for i := range a {
		x, _ := strconv.Atoi(a[i])
		y, _ := strconv.Atoi(b[i])
		if x != y {
			return x > y
		}
	}
	return false
}
func verifyManifest(raw []byte, der []byte) (releaseInfo, error) {
	var v releaseInfo
	var env struct{ Payload, Signature string }
	if len(raw) > 32768 || json.Unmarshal(raw, &env) != nil {
		return v, badRelease
	}
	cert, err := x509.ParseCertificate(der)
	if err != nil {
		return v, badRelease
	}
	key, ok := cert.PublicKey.(*rsa.PublicKey)
	if !ok {
		return v, badRelease
	}
	payload, err := base64.StdEncoding.DecodeString(env.Payload)
	if err != nil {
		return v, badRelease
	}
	sig, err := base64.StdEncoding.DecodeString(env.Signature)
	if err != nil {
		return v, badRelease
	}
	sum := sha256.Sum256(payload)
	if rsa.VerifyPKCS1v15(key, crypto.SHA256, sum[:], sig) != nil || json.Unmarshal(payload, &v) != nil ||
		v.Format != "rollo-release-1" || v.App != "com.xerorollover.rollo" || v.Channel != "stable" || v.AndroidCode < 1 || !validVersion.MatchString(v.Version) || !validHash.MatchString(v.SHA256[winAsset]) || !validHash.MatchString(v.SHA256["Rollo-Android.apk"]) {
		return releaseInfo{}, badRelease
	}
	return v, nil
}
func validFile(path, expected string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, maxPackage+1))
	return err == nil && n > 0 && n <= maxPackage && hex.EncodeToString(h.Sum(nil)) == expected
}
func target(dir string, v releaseInfo) string {
	return filepath.Join(dir, "Rollo-"+v.SHA256[winAsset]+".exe")
}
func staged(dir string, der []byte) (releaseInfo, string) {
	var info releaseInfo
	raw, err := os.ReadFile(filepath.Join(dir, "stable.json"))
	if err != nil {
		return info, ""
	}
	v, err := verifyManifest(raw, der)
	if err != nil || !newer(v, installedVersion()) || !validFile(target(dir, v), v.SHA256[winAsset]) {
		return info, ""
	}
	return v, target(dir, v)
}
func atomicSave(path string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".rollo-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}

type updater struct {
	mu     sync.Mutex
	dir    string
	vault  func(bool, string) (string, error)
	client *http.Client
	der    []byte
}

func releaseRedirect(req *http.Request, via []*http.Request) error {
	if len(via) > 3 || req.URL.Scheme != "https" || req.URL.User != nil || (req.URL.Host != "release-assets.githubusercontent.com" && req.URL.Host != "objects.githubusercontent.com") {
		return badRelease
	}
	req.Header.Del("Authorization")
	return nil
}
func (u *updater) get(ctx context.Context, token, path string, cap int) ([]byte, error) {
	req, _ := http.NewRequestWithContext(ctx, "GET", gitAPI+path, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("User-Agent", "Rollo-Companion")
	req.Header.Set("Cache-Control", "no-cache")
	accept := "application/vnd.github.raw+json"
	if path == "releases/latest" {
		accept = "application/vnd.github+json"
	} else if strings.HasPrefix(path, "releases/assets/") {
		accept = "application/octet-stream"
	}
	req.Header.Set("Accept", accept)
	response, err := u.client.Do(req)
	if err != nil {
		return nil, errors.New("GitHub unreachable. Rollo will retry.")
	}
	defer response.Body.Close()
	if response.StatusCode == 404 {
		return nil, nil
	}
	if response.StatusCode == 403 || response.StatusCode == 401 {
		return nil, errors.New("Check the read-only GitHub token, its expiry and API rate limit.")
	}
	if response.StatusCode != 200 {
		return nil, fmt.Errorf("GitHub returned HTTP %d. Try again later.", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, int64(cap)+1))
	if err != nil || len(data) == 0 || len(data) > cap {
		return nil, badRelease
	}
	return data, nil
}

type candidate struct {
	version  releaseInfo
	envelope []byte
	asset    string
}

func (u *updater) latest(ctx context.Context, token string) (candidate, error) {
	var best candidate
	latest, err := u.get(ctx, token, "releases/latest", 1<<20)
	if err != nil {
		return best, err
	}
	var sources [][2]string
	if latest != nil {
		var release struct {
			Draft, Prerelease bool
			Assets            []struct {
				Name string
				ID   int64
			}
		}
		if json.Unmarshal(latest, &release) != nil {
			return best, badRelease
		}
		var pair [2]string
		for _, asset := range release.Assets {
			if asset.ID <= 0 {
				continue
			}
			path := fmt.Sprintf("releases/assets/%d", asset.ID)
			if asset.Name == "stable.json" {
				pair[0] = path
			}
			if asset.Name == winAsset {
				pair[1] = path
			}
		}
		if !release.Draft && !release.Prerelease && pair[0] != "" {
			sources = append(sources, pair)
		}
	}
	sources = append(sources, [2]string{"contents/stable.json?ref=updates", "contents/" + winAsset + "?ref=updates"})
	for _, src := range sources {
		raw, err := u.get(ctx, token, src[0], 32768)
		if err != nil {
			return best, err
		}
		if raw == nil {
			continue
		}
		info, err := verifyManifest(raw, u.der)
		if err != nil {
			return best, err
		}
		if best.envelope == nil || newer(info, best.version) {
			best = candidate{info, raw, src[1]}
		}
	}
	if best.envelope == nil {
		return best, errors.New("No signed release found. Allow Contents read access to obsidian-chimera/rollo-companion.")
	}
	return best, nil
}
func (u *updater) run(ctx context.Context, op, value string) (any, error) {
	if !u.mu.TryLock() {
		return nil, errors.New("An update check is already running.")
	}
	defer u.mu.Unlock()
	if op == "update-clear" {
		_, err := u.vault(true, "")
		return map[string]string{"state": "setup"}, err
	}
	if op != "update-check" {
		return nil, errors.New("Unsupported update action.")
	}
	token := strings.TrimSpace(value)
	if token == "" {
		var err error
		token, err = u.vault(false, "")
		if err != nil {
			return nil, err
		}
	}
	if token == "" {
		return map[string]string{"state": "setup"}, nil
	}
	if !regexp.MustCompile("^github_pat_[A-Za-z0-9_]{20,350}$").MatchString(token) {
		return nil, errors.New("Use a fine-grained GitHub token restricted to this repository.")
	}
	best, err := u.latest(ctx, token)
	if err != nil {
		return nil, err
	}
	if value != "" {
		if _, err = u.vault(true, token); err != nil {
			return nil, err
		}
	}
	v := best.version
	current := installedVersion()
	if cached, path := staged(u.dir, u.der); path != "" && !newer(v, cached) {
		return map[string]string{"state": "ready", "version": cached.Version}, nil
	}
	if !newer(v, current) {
		if v.Version != current.Version || v.AndroidCode != current.AndroidCode {
			return nil, errors.New("GitHub has an older or inconsistent build. Keeping this version.")
		}
		return map[string]string{"state": "current", "version": v.Version}, nil
	}
	if best.asset == "" {
		return nil, badRelease
	}
	data, err := u.get(ctx, token, best.asset, maxPackage)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(data)
	if len(data) == 0 || !bytes.HasPrefix(data, []byte("MZ")) || hex.EncodeToString(sum[:]) != v.SHA256[winAsset] {
		return nil, badRelease
	}
	if os.MkdirAll(u.dir, 0700) != nil || atomicSave(target(u.dir, v), data) != nil || !validFile(target(u.dir, v), v.SHA256[winAsset]) || atomicSave(filepath.Join(u.dir, "stable.json"), best.envelope) != nil {
		return nil, errors.New("Cannot save the verified update. Check local disk space.")
	}
	return map[string]string{"state": "ready", "version": v.Version}, nil
}
