"""Keep ``schema_models.py`` in sync with ``pipe.schema.json``.

python -m engine.schema_check          # exit 1 if the committed models are stale
python -m engine.schema_check --write  # regenerate the committed models
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMA = REPO_ROOT / "packages" / "pipe-schema" / "pipe.schema.json"
MODELS = Path(__file__).resolve().parent / "schema_models.py"

GENERATOR_ARGS = [
    "--input-file-type",
    "jsonschema",
    "--output-model-type",
    "pydantic_v2.BaseModel",
    "--use-annotated",
    "--field-constraints",
    "--collapse-root-models",
    "--target-python-version",
    "3.12",
    "--disable-timestamp",
]


def generate(output: Path) -> None:
    """Run datamodel-code-generator on the schema, writing to ``output``."""
    command = [
        sys.executable,
        "-W",
        "ignore",
        "-m",
        "datamodel_code_generator",
        "--input",
        str(SCHEMA),
        "--output",
        str(output),
        *GENERATOR_ARGS,
    ]
    subprocess.run(command, check=True, capture_output=True)  # noqa: S603


def _normalized(path: Path) -> str:
    return path.read_text(encoding="utf-8").replace("\r\n", "\n")


def main(argv: list[str]) -> int:
    if "--write" in argv:
        generate(MODELS)
        print(f"wrote {MODELS}")
        return 0
    with tempfile.TemporaryDirectory() as tmp:
        fresh = Path(tmp) / "schema_models.py"
        generate(fresh)
        if _normalized(fresh) == _normalized(MODELS):
            print("schema_models.py is up to date")
            return 0
    print("schema_models.py is stale: run `python -m engine.schema_check --write`")
    return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
