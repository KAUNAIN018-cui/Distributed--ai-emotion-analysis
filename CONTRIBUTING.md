# Contributing

Thanks for your interest. This is a small portfolio project, so keep changes focused.

## Setup
Follow [Local setup](README.md#local-setup) in the README.

## Before opening a pull request
Run the same checks as CI and make sure they pass:

```bash
pip install -r requirements-dev.txt
pytest
npm run lint
npm run build
```

## Guidelines
- One topic per pull request; describe what changed and how you tested it.
- Add or update tests in `tests/` for backend changes.
- Python: match the existing style (type hints, small functions). TypeScript: keep `tsc --noEmit` clean.
- Never commit secrets or `.env` files; add new settings to `.env.example` and the README table.
- Report security issues privately to the maintainer instead of opening a public issue.
