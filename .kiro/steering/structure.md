---
inclusion: always
---

# Repository Structure

```
.
├── .kiro/                 # Kiro: steering, specs, hooks, prompts (COMMITTED, never ignored)
│   ├── steering/          # product.md, tech.md, structure.md, spec-workflow.md, design-system.md
│   ├── specs/             # Kiro-native mirrors of spec-kit features
│   ├── hooks/             # agent hooks (*.kiro.hook)
│   └── prompts/           # spec-kit commands (/speckit.*) for Kiro
├── .specify/              # spec-kit: constitution, templates, scripts
├── specs/                 # spec-kit feature folders: NNN-feature/{spec,plan,tasks}.md
├── apps/
│   ├── web/               # Vite + React frontend
│   └── api/               # FastAPI backend + pipeline engine
├── packages/
│   └── pipe-schema/       # shared pipeline JSON schema
├── docs/                  # strategy, demo script, Kiro usage log, submission checklist
├── LICENSE                # MIT
└── README.md
```

Rules:
- New code goes under `apps/` or `packages/`; never at repo root.
- One feature = one `specs/NNN-name/` folder + one `.kiro/specs/name/` mirror.
- Tests live next to code (`*.test.ts(x)`), in `apps/web/tests/{property,contract,e2e}/`, or in `apps/api/tests/`.
