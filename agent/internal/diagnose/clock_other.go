//go:build !linux

package diagnose

import "errors"

func kernelSynced() (bool, error) { return false, errors.New("nur unter Linux") }
