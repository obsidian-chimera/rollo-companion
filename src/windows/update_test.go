package main

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

func TestSignedUpdate(t *testing.T) {
	secret, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	cert := &x509.Certificate{SerialNumber: big.NewInt(1), NotBefore: time.Now(), NotAfter: time.Now().Add(time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, cert, cert, &secret.PublicKey, secret)
	if err != nil {
		t.Fatal(err)
	}
	asset := []byte("MZmock installer only")
	sum := sha256.Sum256(asset)
	hash := hex.EncodeToString(sum[:])
	now := installedVersion()
	info := releaseInfo{App: "com.xerorollover.rollo", Format: "rollo-release-1", Channel: "stable", Version: "999999.1.2", AndroidCode: now.AndroidCode + 1, SHA256: map[string]string{winAsset: hash, "Rollo-Android.apk": hash}}
	sign := func(v releaseInfo) []byte {
		p, _ := json.Marshal(v)
		s := sha256.Sum256(p)
		sig, err := rsa.SignPKCS1v15(rand.Reader, secret, crypto.SHA256, s[:])
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := json.Marshal(map[string]string{"payload": base64.StdEncoding.EncodeToString(p), "signature": base64.StdEncoding.EncodeToString(sig)})
		return raw
	}
	raw := sign(info)
	if _, e := verifyManifest(raw, releaseCert); e == nil {
		t.Fatal("foreign signing key accepted")
	}
	broken := append([]byte{}, raw...)
	broken[len(raw)/3] ^= 1
	if _, e := verifyManifest(broken, der); e == nil {
		t.Fatal("tampered metadata accepted")
	}
	other := info
	other.App = "other"
	if _, e := verifyManifest(sign(other), der); e == nil {
		t.Fatal("wrong app accepted")
	}
	other = info
	other.Channel = "beta"
	if _, e := verifyManifest(sign(other), der); e == nil {
		t.Fatal("preview accepted")
	}
	for _, v := range []releaseInfo{now, {Version: "0.0.1", AndroidCode: 999}, {Version: "9.9.9", AndroidCode: 1}, {Version: "8.0.0-beta", AndroidCode: 999}} {
		if newer(v, now) {
			t.Fatal("rollback or unstable version")
		}
	}
	saved := ""
	download := 0
	served := asset
	releases := false
	u := updater{dir: t.TempDir(), der: der, vault: func(write bool, s string) (string, error) {
		if write {
			saved = s
		}
		return saved, nil
	}}
	u.client = &http.Client{CheckRedirect: releaseRedirect, Transport: mockHTTP(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host == "api.github.com" && r.Header.Get("Authorization") == "" {
			t.Fatal("no auth")
		}
		data := raw
		status := 200
		headers := http.Header{}
		switch r.URL.String() {
		case gitAPI + "releases/latest":
			if releases {
				data = []byte(`{"assets":[{"id":1,"name":"stable.json"},{"id":2,"name":"Rollo-Windows-x64.exe"}]}`)
			} else {
				status = 404
			}
		case gitAPI + "contents/stable.json?ref=updates":
			if releases {
				status = 404
			}
		case gitAPI + "releases/assets/1":
		case gitAPI + "releases/assets/2":
			status = 302
			headers.Set("Location", "https://release-assets.githubusercontent.com/test")
		case "https://release-assets.githubusercontent.com/test":
			if r.Header.Get("Authorization") != "" {
				t.Fatal("credential forwarded")
			}
			download++
			data = served
		case gitAPI + "contents/" + winAsset + "?ref=updates":
			download++
			data = served
		default:
			t.Fatal(r.URL.String())
		}
		return &http.Response{StatusCode: status, Header: headers, Body: io.NopCloser(bytes.NewReader(data))}, nil
	})}
	run := func(op, value, want string) {
		r, e := u.run(context.Background(), op, value)
		if want == "error" {
			if e == nil {
				t.Fatal("invalid update accepted")
			}
			return
		}
		if e != nil || r.(map[string]string)["state"] != want {
			t.Fatalf("%v: %v", r, e)
		}
	}
	run("update-check", "", "setup")
	token := "github_pat_" + strings.Repeat("x", 30)
	cur := info
	cur.Version = now.Version
	cur.AndroidCode = now.AndroidCode
	raw = sign(cur)
	run("update-check", token, "current")
	if saved != token || download != 0 {
		t.Fatal("unneeded download or missing token")
	}
	raw = sign(info)
	served = []byte("MZtampered")
	run("update-check", "", "error")
	if _, f := staged(u.dir, der); f != "" {
		t.Fatal("tampered installer staged")
	}
	served = asset
	run("update-check", "", "ready")
	_, f := staged(u.dir, der)
	if f == "" {
		t.Fatal("no valid next launch")
	}
	if err := os.WriteFile(f, []byte("broken"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, f := staged(u.dir, der); f != "" {
		t.Fatal("corrupt cache accepted")
	}
	releases = true
	run("update-check", "", "ready")
	run("update-clear", "", "setup")
	if saved != "" {
		t.Fatal("credential not removed")
	}
}
