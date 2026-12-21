package main

import (
	"encoding/json"
	"errors"
	"os"
	"runtime"
	"syscall"
	"unsafe"
)

type blob struct {
	Size uint32
	Data *byte
}

func protect(data []byte, decode bool) ([]byte, error) {
	if len(data) == 0 {
		return nil, errors.New("Empty credentials")
	}
	dst := blob{}
	src := blob{uint32(len(data)), &data[0]}
	name := "CryptProtectData"
	if decode {
		name = "CryptUnprotectData"
	}
	proc := syscall.NewLazyDLL("crypt32.dll").NewProc(name)
	ok, _, err := proc.Call(uintptr(unsafe.Pointer(&src)), 0, 0, 0, 0, 1, uintptr(unsafe.Pointer(&dst)))
	runtime.KeepAlive(data)
	if ok == 0 {
		return nil, err
	}
	defer syscall.LocalFree(syscall.Handle(uintptr(unsafe.Pointer(dst.Data))))
	return append([]byte(nil), unsafe.Slice(dst.Data, int(dst.Size))...), nil
}
func loadAccounts(path string) (map[string]account, error) {
	a := map[string]account{}
	buf, e := os.ReadFile(path)
	if os.IsNotExist(e) {
		return a, nil
	}
	if e != nil {
		return nil, e
	}
	raw, e := protect(buf, true)
	if e != nil {
		return nil, e
	}
	e = json.Unmarshal(raw, &a)
	return a, e
}
func saveAccounts(path string, accounts map[string]account) error {
	raw, e := json.Marshal(accounts)
	if e != nil {
		return e
	}
	buf, e := protect(raw, false)
	if e != nil {
		return e
	}
	if e = os.WriteFile(path+".new", buf, 0600); e != nil {
		return e
	}
	return os.Rename(path+".new", path)
}
