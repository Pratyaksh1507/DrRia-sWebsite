# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues on `Pratyaksh1507/DrRia-sWebsite`. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments`.
- **Comment / close**: `gh issue comment <number> --body "..."`, then `gh issue close <number>`.

Before creating issues, verify `gh repo view --json nameWithOwner` prints `Pratyaksh1507/DrRia-sWebsite`.

## Pull requests as a triage surface

**PRs as a request surface: no.**
