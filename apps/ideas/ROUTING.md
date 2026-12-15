# Routing — apps/ideas

`ideas.eisenhower.school` is a pure static Pages deploy, noindex. No Functions, no `_redirects`. Nothing links to it yet.

| Path | Who | What |
| --- | --- | --- |
| `/` | approved members, the two rosters | Open board and themed rounds |
| `/` signed out, `/public` | anyone | Read-only list: moderator-picked ideas, no names |
| `/moderate` | moderator roster, system admins | Review queue, release, rounds |
| `/settings` | system admin | Name the two rosters |
| `/sign-in`, `/check-email` | anyone | Magic link back to this origin |

## Provisioning (once, by hand)

```sh
export CLOUDFLARE_ACCOUNT_ID=c3b373ae8a90a6494e520f962bdf462b
pnpm exec wrangler pages project create school-ideas --production-branch main
# attach ideas.eisenhower.school to the project, then add the record the Pages
# domain API does not create:  CNAME ideas → school-ideas.pages.dev (proxied)
```

Local dev: `pnpm dev:ideas` → http://localhost:5181, against the API on 8787.
