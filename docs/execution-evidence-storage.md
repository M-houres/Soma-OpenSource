# Execution evidence storage

Soma records the exact file bytes each Notebook Run produced and read. Evidence is
content-addressed, so a file is stored once per Project and hard-linked into every Run that
produced it.

## Layout

```
<data root>/execution-file-evidence/<project>/blobs/sha256-<checksum>
<data root>/execution-file-evidence/<project>/<session>/[frames/<frame>/]<activity>/blobs/sha256-<checksum>
```

- The first path is the canonical blob pool for one Project.
- Every activity entry is a hard link to the same inode, not a copy.
- `run.json` records `contentStorageKey` and the checksum that address each generation.

Hard links cost one directory entry; they do not duplicate file bytes. That is why a Project with
many Runs that reuse the same input data does not grow by the size of the input each time.

## What breaks it

Any tool that reads files and writes new files flattens links into independent copies:

- Windows Explorer "Copy", `xcopy`, or `robocopy` without `/H`
- zip archives; uploads to object storage that walk the tree
- some cloud-sync and backup clients

The evidence itself stays valid: each copy still matches its checksum. Only the space saving is
lost, and the data root can grow to roughly `runs x reused-file-size`.

## Back up without flattening

- Windows: `robocopy <src> <dst> /E /H /COPY:DAT /DCOPY:DAT`
- Linux/macOS: `rsync -aH <src>/ <dst>/`
- Archives: `tar -cf backup.tar <data root>` (GNU tar and bsdtar preserve hard links within one
  archive)

## Check and repair in the app

Settings → Storage → Evidence integrity:

- **Check evidence** is read-only. It walks the Project pools and activity directories, compares
  inode identity, and hashes only entries that are not linked to a canonical blob.
- **Repair evidence links** replaces a verified copy with a hard link to the canonical blob. It
  promotes a duplicate back into the pool when the pool entry is missing.
- Repair refuses to run while a Notebook Run, reviewer task, or session export is active.
- An entry whose bytes no longer match its `sha256-` name is reported as damaged and is **never**
  rewritten.

The same report counts Runs in the last 30 days whose evidence is `partial` or `unavailable`, and
separates those that stopped at the per-Project evidence budget (`generation-budget-exceeded`).
The budget stops new captures; it never deletes existing evidence.
