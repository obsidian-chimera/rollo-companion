package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const scope = "openid email https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/tasks.readonly"
const oauth = "https://accounts.google.com/o/oauth2/v2/auth"
const exchange = "https://oauth2.googleapis.com/token"
const identity = "https://openidconnect.googleapis.com/v1/userinfo"

var httpClient = &http.Client{Timeout: 22 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

type account struct {
	Sub     string    `json:"id"`
	Email   string    `json:"email"`
	Refresh string    `json:"refresh"`
	Access  string    `json:"-"`
	Expiry  time.Time `json:"-"`
}
type token struct {
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	TTL     int    `json:"expires_in"`
}
type request struct{ Op, ID, URL string }
type bridge struct {
	updates           *updater
	vault             func(bool, string) (string, error)
	host, key, client string
	readSecret        func() (string, error)
	open              func(string) error
	save              func(map[string]account) error
	mu                sync.Mutex
	accounts          map[string]account
	state             string
	answer            chan string
	last              time.Time
}

func random() string {
	var b [32]byte
	if _, e := rand.Read(b[:]); e != nil {
		panic(e)
	}
	return base64.RawURLEncoding.EncodeToString(b[:])
}
func (b *bridge) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.Host != b.host {
		http.Error(w, "Unrecognised host", 403)
		return
	}
	if r.Method == "GET" && r.URL.Path == "/callback" {
		b.mu.Lock()
		defer b.mu.Unlock()
		if b.state == "" || r.URL.Query().Get("state") != b.state {
			http.Error(w, "Expired or invalid request.", 400)
			return
		}
		b.state = ""
		b.answer <- r.URL.Query().Get("code")
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprint(w, "Return to Rollo to see the result. You can close this tab.")
		return
	}
	if r.URL.Path != "/api" || r.Header.Get("Origin") != "null" {
		http.Error(w, "Forbidden", 403)
		return
	}
	w.Header().Set("Access-Control-Allow-Origin", "null")
	w.Header().Set("Access-Control-Allow-Methods", "POST")
	w.Header().Set("Access-Control-Allow-Headers", "X-Rollo, Content-Type")
	if r.Method == "OPTIONS" {
		w.WriteHeader(204)
		return
	}
	if r.Method != "POST" || b.key == "" || r.Header.Get("X-Rollo") != b.key {
		http.Error(w, "Invalid session", 403)
		return
	}
	var cmd request
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 18000)).Decode(&cmd) != nil {
		http.Error(w, "Invalid request", 400)
		return
	}
	b.mu.Lock()
	b.last = time.Now()
	b.mu.Unlock()
	val, err := b.call(r.Context(), cmd)
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		val = map[string]string{"error": err.Error()}
	}
	json.NewEncoder(w).Encode(val)
}
func (b *bridge) call(ctx context.Context, c request) (any, error) {
	switch c.Op {
	case "update-check", "update-clear":
		if b.updates == nil {
			return nil, errors.New("Updates unavailable here.")
		}
		return b.updates.run(ctx, c.Op, c.URL)
	case "vault-read", "vault-write":
		if b.vault == nil || len(c.URL) > 4096 {
			return nil, errors.New("Native session store unavailable.")
		}
		return b.vault(c.Op == "vault-write", c.URL)
	case "ping":
		return true, nil
	case "add":
		return b.connect(ctx)
	case "list":
		b.mu.Lock()
		defer b.mu.Unlock()
		list := []map[string]string{}
		for _, a := range b.accounts {
			list = append(list, map[string]string{"id": a.Sub, "email": a.Email})
		}
		return list, nil
	case "remove":
		b.mu.Lock()
		defer b.mu.Unlock()
		old, ok := b.accounts[c.ID]
		if !ok {
			return true, nil
		}
		delete(b.accounts, c.ID)
		if b.save(b.accounts) != nil {
			b.accounts[c.ID] = old
			return nil, errors.New("Could not update device storage.")
		}
		return true, nil
	case "page":
		if !allowed(c.URL) {
			return nil, errors.New("Unsupported request.")
		}
		bearer, err := b.bearer(ctx, c.ID)
		if err != nil {
			return nil, err
		}
		var page json.RawMessage
		err = readGoogle(ctx, c.URL, bearer, &page)
		if err != nil {
			return nil, err
		}
		return page, nil
	}
	return nil, errors.New("Unknown action.")
}

var pathPattern = regexp.MustCompile("^(/calendar/v3/(users/me/calendarList|calendars/[^/]+/events)|/tasks/v1/(users/@me/lists|lists/[^/]+/tasks))$")

func allowed(s string) bool {
	u, e := url.Parse(s)
	if e != nil || u.Scheme != "https" || u.User != nil || u.Fragment != "" || !pathPattern.MatchString(u.Path) || strings.Contains(u.Path, "/../") || strings.Contains(u.Path, "/./") {
		return false
	}
	return u.Host == "www.googleapis.com" && strings.HasPrefix(u.Path, "/calendar/") || u.Host == "tasks.googleapis.com" && strings.HasPrefix(u.Path, "/tasks/")
}
func readGoogle(ctx context.Context, target, access string, out any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", target, nil)
	if err != nil {
		return errors.New("Invalid address.")
	}
	req.Header.Set("Authorization", "Bearer "+access)
	res, err := httpClient.Do(req)
	if err != nil {
		return errors.New("Cannot reach Google. Check your network.")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("Google HTTP %d", res.StatusCode)
	}
	if json.NewDecoder(io.LimitReader(res.Body, 3<<20)).Decode(out) != nil {
		return errors.New("Invalid response from Google.")
	}
	return nil
}
func (b *bridge) swap(ctx context.Context, fields url.Values) (token, error) {
	var t token
	fields.Set("client_id", b.client)
	if b.readSecret != nil {
		secret, err := b.readSecret()
		if err != nil {
			return t, err
		}
		if secret != "" {
			fields.Set("client_secret", secret)
		}
	}
	req, _ := http.NewRequestWithContext(ctx, "POST", exchange, strings.NewReader(fields.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := httpClient.Do(req)
	if err != nil {
		return t, errors.New("Could not reach Google sign-in.")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		var meta struct {
			Error       string
			Description string `json:"error_description"`
		}
		json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&meta)
		if meta.Error == "invalid_client" || strings.Contains(meta.Description, "client_secret") {
			return t, errors.New("Check the Rollo Windows Desktop client. Place its downloaded JSON beside the EXE as rollo-desktop.json and retry. Never use the Web JSON.")
		}
		return t, errors.New("Google declined or expired the authorisation. Connect the account again.")
	}
	if json.NewDecoder(io.LimitReader(res.Body, 32768)).Decode(&t) != nil || t.Access == "" {
		return t, errors.New("Invalid response from Google sign-in.")
	}
	return t, nil
}
func (b *bridge) connect(ctx context.Context) (any, error) {
	verifier, state := random(), random()
	hash := sha256.Sum256([]byte(verifier))
	redirect := "http://" + b.host + "/callback"
	params := url.Values{"client_id": {b.client}, "scope": {scope}, "response_type": {"code"}, "redirect_uri": {redirect}, "state": {state}, "access_type": {"offline"}, "prompt": {"select_account consent"}, "code_challenge_method": {"S256"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(hash[:])}}
	b.mu.Lock()
	if b.answer != nil {
		b.mu.Unlock()
		return nil, errors.New("Finish the current Google sign-in first.")
	}
	ch := make(chan string, 1)
	b.answer = ch
	b.state = state
	b.mu.Unlock()
	defer func() { b.mu.Lock(); b.answer = nil; b.state = ""; b.mu.Unlock() }()
	if b.open(oauth+"?"+params.Encode()) != nil {
		return nil, errors.New("Could not open your browser.")
	}
	var code string
	select {
	case code = <-ch:
	case <-time.After(3 * time.Minute):
		return nil, errors.New("Sign-in timed out. Try again.")
	case <-ctx.Done():
		return nil, errors.New("Sign-in cancelled.")
	}
	if code == "" {
		return nil, errors.New("Google sign-in was cancelled.")
	}
	t, err := b.swap(ctx, url.Values{"code": {code}, "code_verifier": {verifier}, "redirect_uri": {redirect}, "grant_type": {"authorization_code"}})
	if err != nil {
		return nil, err
	}
	var user struct{ Sub, Email string }
	if err = readGoogle(ctx, identity, t.Access, &user); err != nil {
		return nil, err
	}
	if user.Sub == "" || user.Email == "" {
		return nil, errors.New("Google did not return an account.")
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	old, found := b.accounts[user.Sub]
	if t.Refresh == "" {
		t.Refresh = old.Refresh
	}
	if t.Refresh == "" {
		return nil, errors.New("Google did not grant offline access. Reconnect the account.")
	}
	b.accounts[user.Sub] = account{user.Sub, user.Email, t.Refresh, t.Access, time.Now().Add(time.Duration(t.TTL) * time.Second)}
	if b.save(b.accounts) != nil {
		if found {
			b.accounts[user.Sub] = old
		} else {
			delete(b.accounts, user.Sub)
		}
		return nil, errors.New("Cannot save the account for this Windows user.")
	}
	return map[string]string{"id": user.Sub, "email": user.Email}, nil
}
func (b *bridge) bearer(ctx context.Context, id string) (string, error) {
	b.mu.Lock()
	a, found := b.accounts[id]
	b.mu.Unlock()
	if !found {
		return "", errors.New("Please add this account again.")
	}
	if a.Access != "" && time.Until(a.Expiry) > 2*time.Minute {
		return a.Access, nil
	}
	t, err := b.swap(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {a.Refresh}})
	if err != nil {
		return "", err
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	current, ok := b.accounts[id]
	if !ok || current.Refresh != a.Refresh {
		return "", errors.New("Account changed. Refresh your agenda.")
	}
	a.Access = t.Access
	a.Expiry = time.Now().Add(time.Duration(t.TTL) * time.Second)
	if t.Refresh != "" {
		a.Refresh = t.Refresh
	}
	b.accounts[id] = a
	if t.Refresh != "" && b.save(b.accounts) != nil {
		return "", errors.New("Could not save refreshed credentials.")
	}
	return t.Access, nil
}
