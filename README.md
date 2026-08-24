# jsonMLIR-modane

TypeScript AST builder for [jsonMLIR](https://github.com/LouisMaxHa/jsonMLIR).

- **`generated/`** — auto-generated from Pydantic (`python scripts/generate_ts_ast.py` in the parent repo). Do not edit.
- **`manual.ts`** — DSL, `parseTy`, struct registry, `generateJson`. Never overwritten by the generator.

```bash
npm install
npm run example   # prints JSON for examples/somme
```

JSON wire format uses `"$type"` as the discriminant field.
