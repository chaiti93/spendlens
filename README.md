# SpendLens

A private, phone-first web app that reads credit-card statement PDFs, checks
that they add up, and shows where the money went. Everything runs on your
device: no backend, no analytics, nothing uploaded.

**Use it:** https://chaiti93.github.io/spendlens/ — on Android choose
"Install app" in Chrome's menu; on iPhone use Share → "Add to Home Screen".
It works offline once opened.

Status: early. In place: the Advanzia (Gebührenfrei Mastercard) statement
parser and checks, on-device storage with JSON backup, rule-based categories
you can correct once per merchant, a monthly dashboard, and trends across
months with recurring payments, one-offs and a forecast.

## How the forecast works

Simple, explainable statistics that run on the device:

- Large payments (from €150, adjustable per payment) count as one-offs and are
  kept out of the forecast; their monthly average is shown separately.
- Expected everyday spending per category is a weighted average of the last
  six months, with recent months counting more.
- The range is an 80% prediction interval from how much past months varied,
  so it is wide with little history and narrows as statements are added.
- Each past month is also predicted from the months before it, and the app
  reports how often the real month fell inside the range.
- Seasonal patterns are planned once 12 months are stored.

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
