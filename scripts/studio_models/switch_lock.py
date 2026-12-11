"""Coordinate ComfyUI submissions with the host model switcher."""

import os
from contextlib import contextmanager

from .chat_cleanup import CleanupError

if os.name == 'nt':
    import ctypes
    from ctypes import wintypes
else:
    import fcntl

kernel = ctypes.WinDLL('kernel32', use_last_error=True) if os.name == 'nt' else None
if kernel:
    kernel.CreateMutexW.argtypes = (wintypes.LPVOID, wintypes.BOOL, wintypes.LPCWSTR)
    kernel.CreateMutexW.restype = wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.ReleaseMutex.argtypes = (wintypes.HANDLE,)
    kernel.CloseHandle.argtypes = (wintypes.HANDLE,)


@contextmanager
def model_switch_lock():
    busy = 'Модель переключается. Повторите после запуска.'
    if os.name != 'nt':
        with open('/run/lock/noct-gpu-switch.lock', 'a+') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as error:
                raise CleanupError(busy, 409) from error
            yield
        return

    handle = kernel.CreateMutexW(None, False, r'Global\CodexImageStudioGpuSwitch')
    if not handle:
        raise CleanupError('Не удалось проверить переключение модели.', 503)
    try:
        if kernel.WaitForSingleObject(handle, 0) not in (0, 0x80):
            raise CleanupError(busy, 409)
        try:
            yield
        finally:
            kernel.ReleaseMutex(handle)
    finally:
        kernel.CloseHandle(handle)
