package diagnose

import "syscall"

// staUnsync is STA_UNSYNC from <sys/timex.h>: the kernel clock is not synchronised.
const staUnsync = 0x0040

// kernelSynced asks the kernel (adjtimex without changes, needs no rights) whether a
// time service such as systemd-timesyncd has synchronised the clock.
func kernelSynced() (bool, error) {
	var tx syscall.Timex
	if _, err := syscall.Adjtimex(&tx); err != nil {
		return false, err
	}
	return tx.Status&staUnsync == 0, nil
}
