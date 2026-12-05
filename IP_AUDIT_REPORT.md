# Clean-Room Open-Source Audit — AitherContext

- License: MIT
- All source files under `src/` and `tests/` are standalone TypeScript modules built for Atlassian Forge (`@forge/api`, `@forge/resolver`, `@forge/ui`, Vitest).
- Zero hardcoded credentials, tokens, or private endpoints.
- Optional Decision Card webhook bridge uses standard HMAC-SHA256 signing against caller-supplied environment variables.
