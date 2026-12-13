# Repository attribution review

Reviewed 13 December 2026 using commit metadata and the canonical repository's contributor and collaborator APIs.

`kellyxy110` is credited for three historical authored commits, using `kellyxy110@gmail.com`. The account is not a current repository collaborator. Claude attribution appears in historical `Co-Authored-By` commit trailers using `noreply@anthropic.com`. The plugin manifest is branded Shipyard and does not create Git author identity or confer repository access.

The safe change is to suppress future automatic Claude attribution with the documented shared `.claude/settings.json` attribution fields. The marketplace, plugin manifests, skills, and runtime integration remain intact. Genuine author and license credits are preserved.

There is no per-contributor source configuration that removes historical credit from GitHub. Rewriting those commits would change their identities and descendant hashes, require a coordinated force push, and disrupt existing clones and release references. This review does not perform that destructive operation, substitute false identities with mailmap entries, or promise that a cache refresh erases valid authorship. Hiding the entire repository contributor sidebar through GitHub's presentation settings is a separate display choice, not removal of individual historical contributors.

References: [GitHub contributor graphs](https://docs.github.com/en/repositories/viewing-activity-and-data-for-your-repository/viewing-a-projects-contributors), [Claude Code attribution settings](https://code.claude.com/docs/en/settings).
