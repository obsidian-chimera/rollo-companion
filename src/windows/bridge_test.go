package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

type mockHTTP func(*http.Request) (*http.Response, error)

func (f mockHTTP) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestRoutes(t *testing.T) {
	for _, s := range []string{"https://www.googleapis.com/calendar/v3/users/me/calendarList", "https://www.googleapis.com/calendar/v3/calendars/test%40example.com/events?maxResults=3", "https://tasks.googleapis.com/tasks/v1/lists/abc/tasks", "https://tasks.googleapis.com/tasks/v1/users/@me/lists"} {
		if !allowed(s) {
			t.Fatal(s)
		}
	}
	for _, s := range []string{"https://mail.google.com/", "http://www.googleapis.com/calendar/v3/users/me/calendarList", "https://www.googleapis.com/drive/v3/files", "https://tasks.googleapis.com/tasks/v1/lists/../tasks"} {
		if allowed(s) {
			t.Fatal(s)
		}
	}
}
func TestFlow(t *testing.T) {
	saved := ""
	b := &bridge{host: "127.0.0.1:10412", client: "test-client", accounts: map[string]account{}, key: random(), save: func(a map[string]account) error { p, _ := json.Marshal(a); saved = string(p); return nil }}
	send := func(uri string) int {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", uri, nil)
		b.ServeHTTP(w, r)
		return w.Code
	}
	b.open = func(s string) error {
		u, _ := url.Parse(s)
		q := u.Query()
		if q.Get("code_challenge_method") != "S256" || q.Get("state") == "" || q.Get("prompt") != "select_account consent" {
			t.Fatal("Missing consent or PKCE")
		}
		cb := q.Get("redirect_uri") + "?code=mock&state="
		if send(cb+"wrong") != 400 || send(cb+q.Get("state")) != 200 || send(cb+q.Get("state")) != 400 {
			t.Fatal("Bad callback handling")
		}
		return nil
	}
	old := httpClient
	defer func() { httpClient = old }()
	httpClient = &http.Client{Transport: mockHTTP(func(r *http.Request) (*http.Response, error) {
		data := ""
		switch r.URL.String() {
		case exchange:
			r.ParseForm()
			if r.PostForm.Get("client_id") != "test-client" {
				t.Fatal("Wrong client")
			}
			if r.PostForm.Get("grant_type") == "authorization_code" {
				if r.PostForm.Get("code_verifier") == "" {
					t.Fatal("Missing verifier")
				}
				data = "{\"access_token\":\"onlyNative\",\"refresh_token\":\"refreshValue\",\"expires_in\":3600}"
			} else {
				data = "{\"access_token\":\"refreshed\",\"expires_in\":3600}"
			}
		case identity:
			if r.Header.Get("Authorization") != "Bearer onlyNative" {
				t.Fatal("Wrong credential")
			}
			data = "{\"sub\":\"user1\",\"email\":\"one@example.com\"}"
		default:
			t.Fatal("Unexpected network request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data))}, nil
	})}
	ctx := context.Background()
	if _, err := b.call(ctx, request{Op: "add"}); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(saved, "onlyNative") || !strings.Contains(saved, "refreshValue") {
		t.Fatal("Wrong persistence")
	}
	a := b.accounts["user1"]
	a.Expiry = time.Now()
	b.accounts["user1"] = a
	if v, err := b.bearer(ctx, "user1"); err != nil || v != "refreshed" {
		t.Fatal("Refresh failed")
	}
	for _, key := range []string{"", b.key} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "http://"+b.host+"/api", bytes.NewBufferString("{\"op\":\"list\"}"))
		r.Header.Set("Origin", "null")
		r.Header.Set("X-Rollo", key)
		b.ServeHTTP(w, r)
		if key == "" && w.Code != 403 || key != "" && w.Code != 200 || strings.Contains(w.Body.String(), "refresh") {
			t.Fatal("Bridge response")
		}
	}
	b.call(ctx, request{Op: "remove", ID: "user1"})
	if saved != "{}" {
		t.Fatal("Account removal")
	}
}

// Only runs when requested by the offline UI test. Never contacts Google.
func TestDesktopUI(t *testing.T) {
	if os.Getenv("ROLLO_FIXTURE") != "yes" {
		t.Skip()
	}
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	b := &bridge{host: ln.Addr().String(), key: random(), accounts: map[string]account{"fixture": {Sub: "fixture", Email: "test@example.com", Access: "test", Expiry: time.Now().Add(time.Hour)}}}
	httpClient = &http.Client{Transport: mockHTTP(func(r *http.Request) (*http.Response, error) {
		data := "{\"items\":[]}"
		if strings.HasSuffix(r.URL.Path, "calendarList") {
			data = "{\"items\":[{\"id\":\"primary\",\"summary\":\"Class\",\"primary\":true}]}"
		}
		if strings.HasSuffix(r.URL.Path, "events") {
			data = "{\"items\":[{\"summary\":\"Lab meeting\",\"start\":{\"dateTime\":\"2027-06-05T15:00:00Z\"}}]}"
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data))}, nil
	})}
	fmt.Printf("TESTBRIDGE=%d.%s\n", ln.Addr().(*net.TCPAddr).Port, b.key)
	go http.Serve(ln, b)
	io.ReadAll(os.Stdin)
}
