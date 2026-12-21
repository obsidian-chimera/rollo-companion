package main

import (
	"errors"
	"os"
	"sync"
)

func sessionVault(path string) func(bool, string) (string, error) {
	var mu sync.Mutex
	return func(write bool, value string) (string, error) {
		mu.Lock()
		defer mu.Unlock()
		problem := errors.New("Could not access the Windows session store.")
		if !write {
			buf, err := os.ReadFile(path)
			if os.IsNotExist(err) {
				return "", nil
			}
			if err != nil {
				return "", problem
			}
			raw, err := protect(buf, true)
			if err != nil {
				return "", problem
			}
			return string(raw), nil
		}
		if value == "" {
			if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
				return "", problem
			}
			return "", nil
		}
		buf, err := protect([]byte(value), false)
		if err != nil || os.WriteFile(path+".new", buf, 0600) != nil || os.Rename(path+".new", path) != nil {
			return "", problem
		}
		return "", nil
	}
}
