## Soma 4.5.6

Soma 4.5.6 fixes edge cases in attachment intake and Workspace previews so the result of choosing files matches what the user expects.

### Fixes

- Selecting more files than the remaining slots no longer discards the whole batch. Soma keeps the files that fit and reports how many were skipped.
- When a batch mixes images with ordinary files and the selected model does not support images, the ordinary files are still attached. Only the images are blocked, with a clear explanation of how to enable a Vision model.
- Opening a preview while switching from a draft to a selected Session now targets that Session instead of being collapsed or losing focus.
- The Your files menu has a single Add folder entry, and closing the grant dialog returns focus to its trigger so keyboard navigation stays intact.

### Improvements

- Clearer explanations for linked-folder references versus uploads, empty states, and folder access.
