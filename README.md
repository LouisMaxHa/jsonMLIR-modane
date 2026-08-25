# jsonMLIR-modane

TypeScript AST for [jsonMLIR](https://github.com/LouisMaxHa/jsonMLIR), generated from the shared Pydantic JSON Schema.

```bash
# From the parent repo
python scripts/generate_ts_ast.py

# Run the example DSL
npm install
npm run example
```

Layout:

- `schema/ast.schema.json` — exported from Pydantic (`jsonmlir.schema.export`)
- `generated/schema.ts` — TypeScript interfaces (`json-schema-to-typescript`)
- `manual.ts` — DSL helpers (plain JSON objects), never overwritten
