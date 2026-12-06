# SpendLens

A private, phone-first web app that reads credit-card statement PDFs, checks
that they add up, and shows where the money went. Everything runs on your
device: no backend, no analytics, nothing uploaded.

Status: early. In place: the Advanzia (Gebührenfrei Mastercard) statement
parser and checks, on-device storage with JSON backup, rule-based categories
you can correct once per merchant, and a monthly dashboard. Trends across
months, recurring payments and forecasts come next.

## Development

```bash
npm install
npm test        # parser and check tests
npm run check   # type check
npm run dev
```

## Test data and privacy

`fixtures/advanzia-synthetic.items.json` is an invented statement in the real
Advanzia layout (regenerate it with `scripts/make-synthetic-fixture.mjs`).

Real statements go in `fixtures/private/`, which git ignores along with every
`*.pdf`. Tests parse them locally if present; their contents never enter the
repository.
