# Contributing to Shipyard

Thank you for helping improve Shipyard. Keep changes focused, reviewable, and
safe to deploy.

## Development workflow

1. Create a short-lived branch from `main`.
2. Make one coherent change per pull request.
3. Add or update tests when behavior changes.
4. Run the required checks:

   ```bash
   npm run check
   npm run build
   npm run build:vinext
   ```

5. Open a pull request using the repository template.

Never commit `.env*` files, credentials, private keys, generated build output,
or deployment tokens.

## Commit convention

Use Conventional Commits with an optional scope:

```text
type(scope): concise imperative summary
```

Supported types:

- `feat`: user-visible capability
- `fix`: defect correction
- `docs`: documentation only
- `test`: test coverage
- `refactor`: internal change without new behavior
- `perf`: performance improvement
- `build`: build system or dependency behavior
- `ci`: continuous integration
- `chore`: maintenance

Examples:

```text
feat(deploy): add Localnet target
fix(admin): prevent mobile table overflow
docs: document environment readiness requirements
chore(deps): update Supabase client
```

Keep the subject under 72 characters where practical. Use the commit body to
explain motivation, risk, or migration details. Do not mix unrelated changes
in one commit.

Use direct, professional language. Describe the behavior being changed, not the
conversation that led to it. Avoid slogans, exaggerated claims, emojis, and
unsupported promises. Review unpublished messages before publishing; do not
rewrite published history as part of routine implementation work.

## Product writing and interface work

Use complete, concise sentences and consistent product terms. Distinguish a
submitted transaction, successful execution, and final settlement. State unknown
fees or availability explicitly rather than showing zero or claiming success.

Owned source and rendered copy must not contain em-dash characters or their
encoded equivalents. Rewrite the sentence using normal punctuation. Run
`npm run check:copy` before submission. Preserve externally supplied source bytes
and user content used as verification evidence.

The shared redesign is implemented. Preserve its responsive layouts and appearance preferences. Keep transaction and data
logic independent of components. New controls use neutral, opaque surfaces and
accessible behavior in light and dark appearance. Do not add glass styling,
decorative terminal chrome, bright accent palettes, or unnecessary motion.

Runtime and network definitions come from the compatibility manifests. Do not
duplicate a network list or enable writes based on chain ID alone.

## Attribution

Shared Claude Code settings disable automatic AI attribution in future commits
and pull requests without disabling the plugin. Preserve genuine author and
license credits. Historical contributor changes require a separate coordinated
history rewrite; see [the review](docs/REPOSITORY_ATTRIBUTION.md).

## Pull requests

- Prefer squash merging so `main` remains readable.
- Use a Conventional Commit title; it becomes the squash commit subject.
- Describe user impact and testing evidence.
- Call out environment, schema, security, or deployment changes explicitly.
- Do not merge with failing required checks.
- Run `npm run check:copy` and `npm run check:secrets`.
- Build the Cloudflare artifact with `npm run build:vinext`.

## Security

Do not open a public issue containing a vulnerability or credential. Contact
the repository owner privately with reproduction details and affected paths.
