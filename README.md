# Hills

A Basecamp-style hill chart for a GitHub Project run the Shape Up way, set up like [Shape It](https://github.com/shapeitapp/shapeitapp).

**Live:** https://vanwoerden.github.io/hills/ · **Demo:** https://vanwoerden.github.io/hills/?demo

It's a static page (no build step, no server). It reads your Project from the browser with your own token, so it works for private repositories and no project data is ever published.

## Project setup

Add three fields to the GitHub Project. Names and options must match exactly, caps included:

| Field | Type | Options |
|---|---|---|
| `Cycle` | Iteration (or single select) | one iteration per cycle, e.g. 6 weeks |
| `Kind` | Single select | `Pitch`, `Bet` |
| `Appetite` | Single select | e.g. `🐇 Small`, `🐂 Medium`, `🦑 Big` |

Set each item's Kind; give bets a Cycle and an Appetite.

## How the chart is drawn

- Each **bet** in the chosen cycle gets a hill. Its **scopes** are its sub-issues plus the task list under its `Scope` heading (`- [ ] #12`, `- [ ] owner/repo#12`, an issue URL, or plain text).
- A scope's place is its latest `/progress <percentage> [message]` comment. A closed scope is at 100%; a plain-text task is at 0% or 100% by its checkbox. Closed as not planned shows faded.
- A bet's progress is the average of its scopes. The page also lists the latest updates and the pitches.

The [Pitch issue template](https://github.com/shapeitapp/shapeitapp/blob/main/.github/ISSUE_TEMPLATE/pitch.yml) gives bets the right Scope heading.

## Use it

Open the page, then Settings:

- **Owner** and **Project number** (from the project URL, `github.com/users/<owner>/projects/<number>`).
- **Token**: a classic personal access token with `read:project`, plus `repo` if the project holds private issues. It's kept for the tab only, or in local storage if you tick Remember, and sent only to api.github.com.

Links can carry the project: `?owner=<owner>&project=<number>`.

## Develop

```
npm test     # logic tests (Node 22+)
npm start    # serve site/ on http://localhost:8080
```

`site/lib.js` holds the pure logic, `site/github.js` the GraphQL loading, `site/app.js` the page.
Every push to `main` runs the tests and publishes `site/` to the `gh-pages` branch.
