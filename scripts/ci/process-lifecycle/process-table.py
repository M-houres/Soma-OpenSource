"""Independent OS evidence. Never return argv, environment variables or arbitrary errors."""
import json
import sys

import psutil


def windows_snapshot():
    # psutil walks every process through OpenProcess on Windows. Endpoint-security
    # filters can make that take tens of seconds on a busy developer machine, which
    # exhausts the observer's evidence deadline before the lifecycle is exercised.
    # NtQuerySystemInformation returns pid, parent and creation identity in one call.
    import ctypes
    from ctypes import wintypes

    class UnicodeString(ctypes.Structure):
        _fields_ = [
            ("Length", ctypes.c_ushort),
            ("MaximumLength", ctypes.c_ushort),
            ("Buffer", ctypes.c_void_p),
        ]

    class SystemProcessInformation(ctypes.Structure):
        _fields_ = [
            ("NextEntryOffset", wintypes.ULONG),
            ("NumberOfThreads", wintypes.ULONG),
            ("WorkingSetPrivateSize", ctypes.c_longlong),
            ("HardFaultCount", wintypes.ULONG),
            ("NumberOfThreadsHighWatermark", wintypes.ULONG),
            ("CycleTime", ctypes.c_ulonglong),
            ("CreateTime", ctypes.c_longlong),
            ("UserTime", ctypes.c_longlong),
            ("KernelTime", ctypes.c_longlong),
            ("ImageName", UnicodeString),
            ("BasePriority", wintypes.LONG),
            ("UniqueProcessId", ctypes.c_void_p),
            ("InheritedFromUniqueProcessId", ctypes.c_void_p),
        ]

    query = ctypes.WinDLL("ntdll").NtQuerySystemInformation
    query.argtypes = [
        wintypes.ULONG,
        ctypes.c_void_p,
        wintypes.ULONG,
        ctypes.POINTER(wintypes.ULONG),
    ]
    query.restype = wintypes.LONG
    size = 1 << 20
    for _attempt in range(8):
        buffer = ctypes.create_string_buffer(size)
        returned = wintypes.ULONG(0)
        status = query(5, buffer, size, ctypes.byref(returned)) & 0xFFFFFFFF
        if status == 0xC0000004:
            size = max(size * 2, returned.value)
            continue
        if status != 0:
            raise OSError(f"process-snapshot-unavailable:0x{status:08x}")
        break
    else:
        raise RuntimeError("process-snapshot-buffer-growth-failed")

    records = []
    offset = 0
    base = ctypes.addressof(buffer)
    while True:
        item = ctypes.cast(
            base + offset, ctypes.POINTER(SystemProcessInformation)
        ).contents
        pid = int(item.UniqueProcessId or 0)
        if pid > 0:
            records.append(
                {
                    "pid": pid,
                    "parentPid": int(item.InheritedFromUniqueProcessId or 0),
                    "created": item.CreateTime / 10_000_000 - 11_644_473_600,
                    "status": "running",
                }
            )
        if not item.NextEntryOffset:
            break
        offset += item.NextEntryOffset
    return records


def snapshot():
    # The packed SYSTEM_PROCESS_INFORMATION layout below is the native 64-bit one.
    # A 32-bit Python host keeps the portable psutil path instead of guessing.
    if sys.platform == "win32" and sys.maxsize > 2**32:
        records = windows_snapshot()
        if not records:
            raise RuntimeError("empty snapshot")
        return records
    records = []
    for process in psutil.process_iter():
        if process.pid == 0:
            continue
        try:
            records.append({
                "pid": process.pid,
                "parentPid": process.ppid(),
                "created": process.create_time(),
                "status": process.status(),
            })
        except psutil.NoSuchProcess:
            continue
        except psutil.AccessDenied:
            # Keep unknown identities in the table. A selected identity cannot silently disappear.
            records.append({"pid": process.pid, "unknown": True})
    if not records:
        raise RuntimeError("empty snapshot")
    return records


def cleanup(identities):
    results = []
    for identity in identities:
        result = {**identity, "action": "absent"}
        try:
            process = psutil.Process(identity["pid"])
            # The Windows native snapshot and psutil both expose 100 ns FILETIME
            # resolution as a float. Compare at millisecond precision so a harmless
            # float representation difference cannot be mistaken for PID reuse.
            if abs(process.create_time() - identity["created"]) > 0.001:
                result["action"] = "reused-preserved"
            elif process.status() == psutil.STATUS_ZOMBIE:
                result["action"] = "exited-zombie"
            else:
                # psutil checks its cached process identity again before sending the signal.
                process.kill()
                result["action"] = "kill-requested"
        except psutil.NoSuchProcess:
            pass
        except (psutil.AccessDenied, OSError):
            result["action"] = "unconfirmed"
        results.append(result)
    return results


try:
    request = json.load(sys.stdin)
    result = cleanup(request["identities"]) if request["operation"] == "cleanup" else snapshot()
    print(json.dumps({"complete": True, "records": result}))
except Exception as error:
    print(json.dumps({"complete": False, "error": type(error).__name__}))
    sys.exit(1)
