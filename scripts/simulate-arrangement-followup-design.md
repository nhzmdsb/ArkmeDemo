# Arrangement Follow-up Design

## Why the current prototype fails

The first-round extractor schema assumes a single user input and enforces:

- for state `A` and `D`, `note === originalInput`

This works for one-shot extraction, but it conflicts with multi-turn follow-up.
When the user first says:

- `后天去医院`

and then补充：

- `下午三点`

the merged prompt becomes:

- `后天去医院\n补充信息：下午三点`

However, the model may reasonably normalize the final note back to:

- `后天下午三点去医院`

That is semantically correct, but it violates the current strict equality rule.

## Better design

Split the workflow into two protocols:

### Round 1: intent extraction

Return the current A/B/C/D structure.

### Round 2: follow-up completion

When round 1 returns `B`, do not rerun the exact same protocol.
Instead, use a dedicated completion schema such as:

```json
{
  "state": "COMPLETE",
  "title": "去医院",
  "time": "2026-05-20T15:00:00",
  "type": "life",
  "note": "后天下午三点去医院"
}
```

or

```json
{
  "state": "ASK_AGAIN",
  "followUp": "还需要补充什么信息"
}
```

## Implication for product integration

The in-app AI flow should keep a small temporary context object:

- original user input
- last AI state
- follow-up question
- user补充信息

Then the follow-up handler should merge and normalize these fields into a final arrangement object,
instead of pretending the second round is a fresh first-round extraction.
