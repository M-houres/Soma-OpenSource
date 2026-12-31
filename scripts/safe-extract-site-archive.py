#!/usr/bin/env python3
"""Safely extract a Soma website archive into an empty staging directory.

The production deployment scripts run as root. A plain ``tar -xzf`` is not
sufficient there because a crafted archive can contain links, device nodes,
duplicate members, or paths that escape the staging directory. This helper
validates every member before writing anything, then extracts with normalised
ownership and permissions.
"""

from __future__ import annotations

import os
import stat
import sys
import tarfile

MAX_ARCHIVE_BYTES = 128 * 1024 * 1024
MAX_MEMBERS = 20_000
MAX_MEMBER_BYTES = 64 * 1024 * 1024
MAX_TOTAL_BYTES = 512 * 1024 * 1024


def fail(message: str) -> None:
    raise SystemExit(f"safe-extract-site-archive: {message}")


def regular_file(path: str, label: str) -> os.stat_result:
    try:
        info = os.lstat(path)
    except OSError as error:
        fail(f"{label} cannot be inspected: {error}")
    if not stat.S_ISREG(info.st_mode):
        fail(f"{label} must be a regular file: {path}")
    return info


def normalised_member_name(member: tarfile.TarInfo) -> str:
    name = member.name
    if not name:
        fail("archive contains an empty member name")
    if len(name) > 4096:
        fail("archive contains an overlong member name")
    if "\\" in name:
        fail(f"archive member contains a backslash: {name!r}")
    if any(ord(character) < 32 or ord(character) == 127 for character in name):
        fail(f"archive member contains a control character: {name!r}")
    if name.startswith("/"):
        fail(f"archive member is absolute: {name!r}")

    normalised = name
    while normalised.startswith("./"):
        normalised = normalised[2:]
    if normalised in ("", "."):
        if member.isdir():
            return "."
        fail(f"archive member has an empty path: {name!r}")
    if normalised.endswith("/"):
        if not member.isdir():
            fail(f"non-directory member has a trailing slash: {name!r}")
        normalised = normalised[:-1]
    if not normalised:
        fail(f"archive member has an empty path: {name!r}")
    parts = normalised.split("/")
    if any(part in ("", ".", "..") for part in parts):
        fail(f"archive member has an unsafe path: {name!r}")
    return normalised


def validate_members(members: list[tarfile.TarInfo]) -> None:
    if not members:
        fail("archive is empty")
    if len(members) > MAX_MEMBERS:
        fail(f"archive contains more than {MAX_MEMBERS} members")

    seen: set[str] = set()
    files: set[str] = set()
    directories: set[str] = set()
    total_bytes = 0

    for member in members:
        name = normalised_member_name(member)
        if name in seen:
            fail(f"archive contains a duplicate member: {name!r}")
        seen.add(name)

        if member.issparse():
            fail(f"archive contains a sparse member: {name!r}")
        if member.isdir():
            directories.add(name)
            continue
        if not member.isfile():
            fail(f"archive contains a forbidden member type: {name!r}")
        if member.size < 0 or member.size > MAX_MEMBER_BYTES:
            fail(f"archive member is too large: {name!r}")
        total_bytes += member.size
        if total_bytes > MAX_TOTAL_BYTES:
            fail(f"archive expands beyond {MAX_TOTAL_BYTES} bytes")
        files.add(name)

    if not files:
        fail("archive contains no regular files")
    for name in files:
        parts = name.split("/")
        for index in range(1, len(parts)):
            parent = "/".join(parts[:index])
            if parent in files:
                fail(f"archive member has a file as a parent: {name!r}")
    for name in directories:
        if name in files:
            fail(f"archive member is both a file and a directory: {name!r}")


def sanitise_members(members: list[tarfile.TarInfo]) -> None:
    for member in members:
        member.uid = 0
        member.gid = 0
        member.uname = "root"
        member.gname = "root"
        member.mode = 0o755 if member.isdir() else 0o644


def verify_extracted_tree(destination: str, expected_bytes: int) -> tuple[int, int]:
    files = 0
    directories = 0
    actual_bytes = 0

    def walk_error(error: OSError) -> None:
        fail(f"extracted tree cannot be inspected: {error}")

    for root, child_directories, child_files in os.walk(
        destination, followlinks=False, onerror=walk_error
    ):
        for name in child_directories:
            path = os.path.join(root, name)
            if os.path.islink(path) or not stat.S_ISDIR(os.lstat(path).st_mode):
                fail(f"extracted tree contains a non-directory entry: {path}")
            directories += 1
        for name in child_files:
            path = os.path.join(root, name)
            info = os.lstat(path)
            if not stat.S_ISREG(info.st_mode):
                fail(f"extracted tree contains a non-regular entry: {path}")
            files += 1
            actual_bytes += info.st_size
    if actual_bytes != expected_bytes:
        fail(f"extracted byte count {actual_bytes} does not match archive {expected_bytes}")
    return files, directories


def main() -> None:
    if len(sys.argv) != 3:
        fail("usage: safe-extract-site-archive.py <archive.tar.gz> <empty-directory>")
    archive_path, destination = sys.argv[1], sys.argv[2]

    archive_info = regular_file(archive_path, "archive")
    if archive_info.st_size <= 0 or archive_info.st_size > MAX_ARCHIVE_BYTES:
        fail(f"archive size must be between 1 and {MAX_ARCHIVE_BYTES} bytes")

    try:
        destination_info = os.lstat(destination)
    except OSError as error:
        fail(f"destination cannot be inspected: {error}")
    if not stat.S_ISDIR(destination_info.st_mode) or os.path.islink(destination):
        fail(f"destination must be a real directory: {destination}")
    if os.listdir(destination):
        fail(f"destination is not empty: {destination}")

    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0)
    try:
        descriptor = os.open(archive_path, flags)
    except OSError as error:
        fail(f"archive cannot be opened safely: {error}")

    with os.fdopen(descriptor, "rb") as archive_file:
        opened_info = os.fstat(archive_file.fileno())
        if (opened_info.st_dev, opened_info.st_ino) != (archive_info.st_dev, archive_info.st_ino):
            fail("archive changed while it was being opened")
        try:
            with tarfile.open(fileobj=archive_file, mode="r:gz") as archive:
                members = archive.getmembers()
                validate_members(members)
                sanitise_members(members)
                expected_bytes = sum(member.size for member in members if member.isfile())
                try:
                    archive.extractall(destination, members=members, filter="data")
                except TypeError:
                    archive.extractall(destination, members=members)
        except (tarfile.TarError, OSError) as error:
            fail(f"archive extraction failed: {error}")

    files, directories = verify_extracted_tree(destination, expected_bytes)
    print(f"safe-extract: files={files} directories={directories} bytes={expected_bytes}")


if __name__ == "__main__":
    main()
