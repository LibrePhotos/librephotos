# Formal verification

TLA+ models of the stateful parts of LibrePhotos, checked with [everystate](https://www.npmjs.com/package/everystate),
a TLA+ model checker with TLC's command line in one binary (no Java). A test checks the cases someone wrote; a
model checker checks every order of steps in a small model of the design, including crashes, retries and
timeouts. It verifies the model, not the code, so each model says which code it stands for and at which
commit it was last compared with it.

The guide is [Formal verification](../apps/docs/docs/development/contribution/formal-verification.md) in the docs.

## Run it

From the repo root, with the Node version in `apps/frontend/.nvmrc`:

```sh
node scripts/check-verification.mjs                 # every configuration, through everystate@0.4.12's native binary
node scripts/check-verification.mjs --only jobs/    # one area, or --only jobs/QueueLease for one spec
EVERYSTATE=/path/to/everystate node scripts/check-verification.mjs   # a local binary instead
node scripts/check-verification.mjs --record-timings   # refresh timings.json after adding a slow configuration
```

It fails when a result differs from `expectations.json`, when a `.cfg` has no entry there, or when a glob in
`stateful-paths.json` matches no file. CI runs it in `.github/workflows/verification.yml`, split into four
jobs with `--shard i/4`.

One model by hand, from its folder:

```sh
npx everystate@0.4.12 -json -config QueueLeaseStall.cfg QueueLease.tla
```

Exit 0 is a pass, 12 an invariant violation, 13 a liveness violation, 11 a deadlock, 150/151 a spec or
config that does not parse. With `-json` the last line of stdout is one object with `status`, `name` (the
violated property) and `trace` (the shortest path to it).

## Layout

| Path | What |
| --- | --- |
| `<area>/` | one folder per area, holding only `.tla` specs and `.cfg` configurations, plus a `README.md` |
| `<area>/README.md` | what each spec models, which file and function each action stands for, the bounds, and the commit it was last confirmed against |
| `expectations.json` | the expected result of every configuration |
| `stateful-paths.json` | the globs of stateful code (`include`, `exclude`, and `gated` globs that count a file only when it writes or caches): a change there needs a change here in the same PR |
| `timings.json` | the seconds of each configuration that takes a second or more, used to run the slowest first and to balance the CI shards |
| `COVERAGE.md` | the stateful areas of the repo and which of them have models yet |

Areas: [`caches`](caches/README.md), [`jobs`](jobs/README.md), [`uploads`](uploads/README.md), [`scanning`](scanning/README.md),
[`metadata`](metadata/README.md), [`faces`](faces/README.md), [`trash`](trash/README.md), [`web-core`](web-core/README.md),
[`mobile-sync`](mobile-sync/README.md), [`mobile-device`](mobile-device/README.md), [`desktop-data`](desktop-data/README.md), [`desktop-io`](desktop-io/README.md),
[`auth`](auth/README.md), [`organize`](organize/README.md), [`sharing`](sharing/README.md), [`web-ui`](web-ui/README.md), [`derived`](derived/README.md), [`platform`](platform/README.md).

A `private/` folder under an area holds models of unpublished security findings. It is ignored by git and
by `check-verification.mjs`; its models move out of it when the advisory is published.

## The method in brief

1. Pick the promise: one sentence the code must keep, such as "two workers never run the same task".
2. Model the steps, not the code: one variable per piece of state that matters, one action per step that can
   interleave with others. A read followed by a write is two actions unless a lock or transaction makes it
   one. Include kills, lost replies, timeouts and retries. Name actions after the code and comment which
   function each stands for.
3. Bound it in the `.cfg`: 2 or 3 workers, 1 or 2 crashes. Most design bugs show up at these sizes.
4. State the properties: `TypeOK` first, then the promise as an `INVARIANT` or a `PROPERTY`.
5. Run it. On a violation, retell the trace in the code's words and decide against the code whether it is a
   real bug or a step the code cannot take.
6. See it fail: a mutation configuration that breaks the model the way the code could be broken (remove the
   lock, reorder two steps) must report the violation.
7. Report what was checked, at which bounds, and what the model leaves out. Never weaken a property or a
   model to get a pass.

## Kinds of configuration

| Kind | Expected | In `expectations.json` |
| --- | --- | --- |
| current code that keeps its promise, or a model of a proposed fix | `ok` | `"expect": "ok"` |
| current code with an open bug | the violation | `"expect": { "status", "name" }` and `"bug": { "finding", "description" }` |
| mutation: a deliberately broken variant | the violation | `"expect": { "status", "name" }` and `"mutation": "<what is broken>"` |

`status` and `name` are the values `everystate -json` reports (`invariant`, `liveness`, `action-property`,
`deadlock`, ...); a deadlock has no property, so its `expect` is `{ "status": "deadlock" }` alone. `finding` is the number of the finding in the maintainers' verification report, or `null`
for a lead that has no number yet.

A PR that fixes a bug changes the code and its model in the same PR: the configuration that models the current
code then passes, so its entry becomes `"expect": "ok"` without the `bug` field. Where the fix differs from
the modelled fix, update the spec so it describes the new code.

## Add a spec

1. Put `<Spec>.tla` and its configurations in `verification/<area>/` (a new folder for a new area).
   Comment each action with the file and function it stands for.
2. Write the configurations: one for the current code, one mutation that fails, and, for a bug, one for the
   fix.
3. Run each one and add an entry per configuration to `expectations.json`.
4. Describe the spec in `<area>/README.md`: the promise, the action table, the bounds, the kind and expected
   result of each configuration, and "Last confirmed against the code at <commit>".
5. Run `node scripts/check-verification.mjs`.
