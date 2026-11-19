# Contract: Medium Provider and Answer Envelope

## Provider protocol (`apps/api/medium/providers/__init__.py`)

```python
class MediumProvider(Protocol):
    name: str                       # "bedrock" | "anthropic" | "scripted"
    def available(self) -> bool: ...  # configured and constructed without error
    async def complete(self, turns: Sequence[Turn], *, timeout_s: float) -> ProviderReply: ...

@dataclass(frozen=True)
class ProviderReply:
    content: tuple[Any, ...]   # raw content blocks, echoed back unchanged on retry
    text: str                  # concatenated text blocks (the JSON envelope)
    stop_reason: str           # "end_turn" | "max_tokens" | "refusal" | …

class ProviderError(Exception):
    kind: Literal["timeout", "unavailable", "refused", "error"]
```

**Rules**:

- A provider makes exactly **one** network request per `complete()` call. SDK retries
  are off (`max_retries=0`).
- How replies map to outcomes:

  | Reply | Result |
  |---|---|
  | `stop_reason == "refusal"` | `ProviderError("refused")`, shown as `502 medium_error` |
  | `stop_reason == "max_tokens"` | A normal reply whose text is unreadable; it fails the checks (`unreadable_answer`) |
  | `refused` or `error` | `502 medium_error` |
  | `timeout` | `504 medium_timeout` |
  | `unavailable` | `503 medium_unavailable` |

- The service owns `system`, the generation schema and `turns`. A provider only
  translates them into one SDK call.
- Credentials are read from the environment by the SDK and never logged.

**Configuration** (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `PHANTOM_MEDIUM_PROVIDER` | `bedrock` | `bedrock`, `anthropic`, `scripted` or `off` |
| `PHANTOM_MEDIUM_MODEL` | `anthropic.claude-opus-5-5` (bedrock) / `claude-opus-5-5` (anthropic) | The model id |
| `PHANTOM_MEDIUM_EFFORT` | `low` | `output_config.effort` |
| `PHANTOM_MEDIUM_STRUCTURED` | `1` | Use `output_config.format` with the generation schema |
| `PHANTOM_MEDIUM_DAILY_CAP` | `300` | Live summons per UTC day per process |
| `AWS_REGION` + the standard AWS credential chain | — | Bedrock |
| `ANTHROPIC_API_KEY` | — | Anthropic provider |

## Request shape (built by `medium/prompt.py`)

- `system`: one text block with `cache_control: {"type": "ephemeral"}`. Its contents
  are described in research R5. It is byte-identical across requests: no timestamps
  and no per-request data.
- `messages` on attempt 1:
  `[{role: "user", content: "<request>…user text…</request>"}]`.
- `messages` on attempt 2 adds `{role: "assistant", content: <attempt-1 content,
  unchanged>}`, then a user turn:

  ```text
  Your answer was rejected. Problems:
  - [cycle] Connection from 'b' to 'a' makes a loop (node: a)
  - [unknown_address] 'https://example.org/feed' is not in the request or the catalog (node: src1, path: config.url)
  Return a corrected answer as the same JSON envelope.
  ```

- `output_config`: `{"effort": <effort>, "format": {"type": "json_schema", "schema": <generation schema>}}`.
  The `format` key is left out when `PHANTOM_MEDIUM_STRUCTURED=0`.
- `max_tokens: 8000`.
- `thinking` is left out (adaptive is the default on the model).

## Answer envelope (what the model must return)

```json
{ "kind": "pipe", "pipe": { "schemaVersion": 1, "...": "..." }, "leftOut": ["Sending email is not something a pipe can do."], "reason": "" }
```

```json
{ "kind": "decline", "pipe": null, "leftOut": [], "reason": "Name a feed address: no catalog feed covers knitting patterns." }
```

The envelope is flat: the fields that do not belong to `kind` are ignored when parsing, and
any other top-level key is unreadable. `medium/envelope.py` parses it. The parser is pure and never raises: any parse or
shape problem gives one `unreadable_answer` problem.

## Generation schema derivation (`medium/generation_schema.py`)

Input is `engine.validate.load_schema()`. The function is pure and deterministic, and
a snapshot test pins its output.

1. Copy the schema's `$defs` into the envelope's `$defs` and add the pipe itself as
   `$defs.Pipe`; references stay as `$ref`.
2. Turn `oneOf` into `anyOf`.
3. Remove `if`/`then`/`else`, `pattern`, `minLength`, `maxLength`, `minimum`,
   `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `minItems`, `maxItems`,
   `default`, `examples`, `$id` and `$schema`.
4. Remove properties whose `additionalProperties` is not `false` (today that is only
   the JSON source `extraPaths`) and the `example` flag.
5. Wrap the result in the flat envelope
   `{kind: enum["pipe","decline"], pipe: anyOf[Pipe, null], leftOut: string[], reason: string}`,
   with `additionalProperties: false` and `required` set on every object.

The engine validator is still the judge. The derived schema only guides decoding.
