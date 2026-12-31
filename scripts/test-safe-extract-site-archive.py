#!/usr/bin/env python3

from __future__ import annotations

import io
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

HELPER = Path(__file__).with_name("safe-extract-site-archive.py")


class SafeExtractSiteArchiveTest(unittest.TestCase):
    def create_archive(self, root: Path, entries: list[tuple[str, bytes, bytes, str]]) -> Path:
        archive_path = root / "fixture.tar.gz"
        with tarfile.open(archive_path, "w:gz") as archive:
            for name, member_type, data, linkname in entries:
                member = tarfile.TarInfo(name)
                member.type = member_type
                member.mode = 0o6755
                member.linkname = linkname
                member.size = len(data) if member_type == tarfile.REGTYPE else 0
                archive.addfile(member, io.BytesIO(data) if data else None)
        return archive_path

    def run_helper(self, archive: Path, destination: Path) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(HELPER), str(archive), str(destination)],
            check=False,
            capture_output=True,
            text=True,
        )

    def assert_rejected(self, entries: list[tuple[str, bytes, bytes, str]], expected: str) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            destination = root / "destination"
            destination.mkdir()
            archive = self.create_archive(root, entries)
            result = self.run_helper(archive, destination)
            self.assertNotEqual(result.returncode, 0, result.stdout)
            self.assertIn(expected, result.stderr)
            self.assertEqual(list(destination.iterdir()), [])

    def test_accepts_regular_files_and_directories_and_sanitises_modes(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            destination = root / "destination"
            destination.mkdir()
            archive = self.create_archive(
                root,
                [
                    ("./", tarfile.DIRTYPE, b"", ""),
                    ("./assets/", tarfile.DIRTYPE, b"", ""),
                    ("./assets/app.js", tarfile.REGTYPE, b"console.log('ok')\n", ""),
                    ("./index.html", tarfile.REGTYPE, b"<html></html>\n", ""),
                ],
            )
            result = self.run_helper(archive, destination)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual((destination / "assets/app.js").read_bytes(), b"console.log('ok')\n")
            if os.name != "nt":
                self.assertEqual((destination / "assets/app.js").stat().st_mode & 0o7777, 0o644)
                self.assertEqual((destination / "assets").stat().st_mode & 0o7777, 0o755)
            self.assertIn("safe-extract: files=2 directories=1 bytes=32", result.stdout)

    def test_rejects_parent_traversal(self) -> None:
        self.assert_rejected(
            [("../escaped.txt", tarfile.REGTYPE, b"escape", "")],
            "unsafe path",
        )

    def test_rejects_nested_parent_traversal(self) -> None:
        self.assert_rejected(
            [("assets/../../escaped.txt", tarfile.REGTYPE, b"escape", "")],
            "unsafe path",
        )

    def test_rejects_absolute_path(self) -> None:
        self.assert_rejected(
            [("/etc/passwd", tarfile.REGTYPE, b"escape", "")],
            "absolute",
        )

    def test_rejects_symbolic_link(self) -> None:
        self.assert_rejected(
            [("assets/link", tarfile.SYMTYPE, b"", "/etc/passwd")],
            "forbidden member type",
        )

    def test_rejects_hard_link(self) -> None:
        self.assert_rejected(
            [("assets/hard", tarfile.LNKTYPE, b"", "../../etc/passwd")],
            "forbidden member type",
        )

    def test_rejects_fifo(self) -> None:
        self.assert_rejected(
            [("assets/fifo", tarfile.FIFOTYPE, b"", "")],
            "forbidden member type",
        )

    def test_rejects_duplicate_member(self) -> None:
        self.assert_rejected(
            [
                ("index.html", tarfile.REGTYPE, b"first", ""),
                ("index.html", tarfile.REGTYPE, b"second", ""),
            ],
            "duplicate member",
        )

    def test_rejects_file_used_as_parent(self) -> None:
        self.assert_rejected(
            [
                ("assets", tarfile.REGTYPE, b"not a directory", ""),
                ("assets/app.js", tarfile.REGTYPE, b"child", ""),
            ],
            "file as a parent",
        )

    def test_rejects_control_character_in_name(self) -> None:
        self.assert_rejected(
            [("index\n.html", tarfile.REGTYPE, b"newline", "")],
            "control character",
        )

    def test_rejects_empty_archive(self) -> None:
        self.assert_rejected([], "archive is empty")

    def test_rejects_non_gzip_archive(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            destination = root / "destination"
            destination.mkdir()
            archive = root / "fixture.tar.gz"
            archive.write_bytes(b"not a gzip archive")
            result = self.run_helper(archive, destination)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("archive extraction failed", result.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
