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
	limited := false
	download := 0
	served := asset
	releases := false
	u := updater{dir: t.TempDir(), der: der}
	u.client = &http.Client{CheckRedirect: releaseRedirect, Transport: mockHTTP(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" || r.URL.User != nil {
			t.Fatal("public updates must be anonymous")
		}
		data := raw
		status := 200
		headers := http.Header{}
		switch r.URL.String() {
		case gitAPI + "releases/latest":
			if limited {
				status = 403
			} else if releases {
				data = []byte(`{"assets":[{"id":1,"name":"stable.json"},{"id":2,"name":"Rollo-Windows-x64.exe"}]}`)
			} else {
				status = 404
			}
		case publicFeed + "stable.json":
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
		case publicFeed + winAsset:
			download++
			data = served
		default:
			t.Fatal(r.URL.String())
		}
		return &http.Response{StatusCode: status, Header: headers, Body: io.NopCloser(bytes.NewReader(data))}, nil
	})}
	run := func(want string) {
		r, e := u.run(context.Background())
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
	cur := info
	cur.Version = now.Version
	cur.AndroidCode = now.AndroidCode
	raw = sign(cur)
	run("current")
	limited = true
	run("current")
	limited = false
	if download != 0 {
		t.Fatal("unneeded download")
	}
	raw = sign(info)
	served = []byte("MZtampered")
	run("error")
	if _, f := staged(u.dir, der); f != "" {
		t.Fatal("tampered installer staged")
	}
	served = asset
	run("ready")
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
	run("ready")
	if download != 3 {
		t.Fatalf("unexpected number of downloads %d", download)
	}
}
