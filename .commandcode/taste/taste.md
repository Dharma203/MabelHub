# Taste

## Workflow

- Do not call a task finished until the build has run and the UI has been checked in a browser; typecheck and unit tests alone are not enough. Confidence: 0.5
- When a displayed status is wrong, fix it in the backend data logic rather than patching only the one page, even if the change affects other pages; the user prefers consistent API data across screens. Confidence: 0.5
- When restoring or merging work across branches, always use the newest per-file version and verify each file individually instead of bulk-checking-out one branch — never overwrite newer work with an older version. Confidence: 0.7
