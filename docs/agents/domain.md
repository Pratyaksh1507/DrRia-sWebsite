# Domain Docs

Single-context repo. Before exploring a domain area, read:

- **`GLOSSARY.md`** at the repo root (if present)
- **`docs/adr/`** (if present)

If either does not exist yet, proceed silently.

## File structure

```
/
├── GLOSSARY.md
├── docs/adr/
└── app/, components/, lib/, data/, supabase/, tests/
```

## Use the glossary's vocabulary

Use canonical terms from `GLOSSARY.md` consistently in code, specs, tests, and PR descriptions. Flag conflicts with any ADR explicitly rather than silently overriding.
