# Knowledge base

Every file in this directory is a source of truth for Ask Aryan. The bot can
only say what these files say — nothing else. If an answer is wrong or missing,
the fix belongs here, not in the prompt.

## Rules

1. **Facts only.** No marketing copy, no invented numbers, no aspirational
   claims. A wrong fact in here becomes a confident wrong answer in production.
2. **One topic per file.** The filename becomes the source chip shown under an
   answer, so `resume.md` surfaces as "Resume".
3. **Short sections with real headings.** The chunker splits on blank lines and
   keeps headings with their body, so well-structured markdown retrieves better
   than one long paragraph.
4. **Mark unknowns, do not fill them.** Write `TODO(aryan): ...` for anything
   you have not confirmed. `npm run ingest` refuses to index any file that still
   contains a TODO marker, so an unverified fact cannot reach production by
   accident. Override deliberately with `npm run ingest -- --allow-todo`.
5. **Re-ingest after editing.** `npm run ingest` replaces all chunks for each
   file it reads, so edits and deletions both take effect.

## Files

| File | What belongs in it |
| --- | --- |
| `resume.md` | Roles, dates, employers, what was built at each |
| `skills.md` | Languages, frameworks, databases, cloud, tooling |
| `projects.md` | Aryan's own public projects: problem, design, stack, links |
| `case-studies.md` | Production systems built in client work, described without naming them |
| `services-and-rates.md` | What Aryan takes on, engagement models, rates |
| `availability.md` | Capacity, timezone overlap, start date |
| `faq.md` | Direct answers to the questions clients actually ask |

`availability.md` and `services-and-rates.md` go stale fastest. Re-read them
before sending the link into a proposal.

## Client confidentiality

Work done at an employer or for a client belongs in `case-studies.md`, and it
goes in **unnamed**. The bot is public, so a product name, a client name or a
partner's name in here is a name Aryan has published on their behalf without
being asked.

What goes in: what the system does, how it was architected, which technologies
were used, and the engineering decisions Aryan made. That is his own work
history and it is his to describe.

What stays out, without exception:

- Product, client, partner or customer names, and internal codenames.
- Source code, configuration or schemas copied from a client codebase.
- Security findings, penetration-test results or anything describing how a
  system could be attacked. Naming the *practice* ("ran recurring security
  reviews") is fine; naming a finding is not.
- Internal URLs, hostnames, account identifiers, credentials or key names.
- Unreleased plans, internal tickets, metrics and test data.

Employers' own names (`resume.md`) are a different matter: those are already
public on Aryan's résumé and LinkedIn.

Before each ingest, it is worth a quick check that nothing named has crept in:

```bash
grep -rniE '<client>|<product>|<partner>' knowledge/
```
