/**
 * Hand-written helpers for the jsonMLIR TypeScript AST.
 *
 * This file is never overwritten by ``scripts/generate_ts_ast.py``.
 */
import {
    BinaryOp,
    CallOp,
    CondOp,
    ConstOp,
    DefineFunctionOp,
    DefineStructOp,
    FieldType,
    FunctionOp,
    MathOp,
    MathOperator,
    ModuleJsonOp,
    Operator,
    PrintOp,
    Scalar,
    SetOp,
    TyBuffer,
    TyMemref,
    TyPtr,
    TyScalar,
    TySOA,
    TyStruct,
    UnaryOp,
    UnaryOperator,
    VarOp,
    WhileOp,
    AllocOp,
    AllocaOp,
    type BaseValue,
    type ModuleStatement,
    type SetValue,
    type TyNode,
} from './generated/index.js';

// ── Scalar helpers ────────────────────────────────────────────────────────

export enum ScalarFamily {
    int = 'int',
    float = 'float',
    idx = 'index',
}

const BYTE_SIZES: Record<Scalar, number> = {
    [Scalar.i1]: 1, [Scalar.I1]: 1, [Scalar.i8]: 1, [Scalar.I8]: 1,
    [Scalar.i16]: 2, [Scalar.I16]: 2, [Scalar.f16]: 2,
    [Scalar.i32]: 4, [Scalar.I32]: 4, [Scalar.f32]: 4,
    [Scalar.i64]: 8, [Scalar.I64]: 8, [Scalar.f64]: 8, [Scalar.idx]: 8,
    [Scalar.f80]: 10, [Scalar.f128]: 16,
};

export function byteSize(scalar: Scalar): number {
    return BYTE_SIZES[scalar];
}

export function kindOf(scalar: Scalar): ScalarFamily {
    const int = new Set([Scalar.i64, Scalar.i32, Scalar.i16, Scalar.i8, Scalar.i1,
        Scalar.I64, Scalar.I32, Scalar.I16, Scalar.I8, Scalar.I1]);
    const flt = new Set([Scalar.f16, Scalar.f32, Scalar.f64, Scalar.f80, Scalar.f128]);
    if (int.has(scalar)) return ScalarFamily.int;
    if (flt.has(scalar)) return ScalarFamily.float;
    return ScalarFamily.idx;
}

export function parseScalar(value: string | Scalar): Scalar {
    if (typeof value !== 'string') return value;
    const found = (Object.values(Scalar) as string[]).find(s => s === value);
    if (found === undefined) throw new Error(`Unknown scalar type: ${value}`);
    return found as Scalar;
}

// ── Struct registry ───────────────────────────────────────────────────────

export type StructDef = {
    name: string;
    size: number;
    fields: readonly FieldType[];
};

export const structsRegistry = new Map<string, StructDef>();

export function registerStruct(
    name: string,
    size: number,
    fields: readonly FieldType[],
): void {
    structsRegistry.set(name, { name, size, fields });
}

export function lookupStruct(name: string): StructDef {
    const def = structsRegistry.get(name);
    if (def === undefined) {
        throw new Error(
            `Struct ${JSON.stringify(name)} is not defined. `
            + 'Call DefineStruct before querying its size.',
        );
    }
    return def;
}

// ── Type parsing & byte sizes ─────────────────────────────────────────────

export function parseTy(value: unknown): TyNode {
    if (value instanceof TyScalar || value instanceof TyStruct
        || value instanceof TyMemref || value instanceof TyBuffer
        || value instanceof TySOA || value instanceof TyPtr) {
        return value;
    }

    if (typeof value === 'string') {
        return new TyScalar(parseScalar(value));
    }

    if (value !== null && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        const kind = (obj['$type'] ?? obj['type']) as string | undefined;

        if (kind === 'scalar' || 'name' in obj && kind === undefined) {
            const name = obj['name'] ?? obj['scalar'];
            return new TyScalar(parseScalar(String(name)));
        }
        if (kind === 'struct' || 'struct' in obj) {
            return new TyStruct(String(obj['name'] ?? obj['struct']));
        }
        if (kind === 'memref' || 'memref' in obj) {
            const items = (obj['memref'] ?? obj['dims']) as unknown[];
            const dims = Array.isArray(items) ? items : obj['dims'];
            if (Array.isArray(dims) && 'base' in obj) {
                return new TyMemref(
                    (obj['dims'] as (number | null)[]),
                    parseTy(obj['base']),
                );
            }
            if (Array.isArray(obj['memref'])) {
                const arr = obj['memref'] as unknown[];
                return new TyMemref(
                    arr.slice(0, -1).map(d => d === null ? null : Number(d)),
                    parseTy(arr[arr.length - 1]),
                );
            }
        }
        if (kind === 'ptr' || 'addr' in obj) {
            return new TyPtr(parseTy(obj['base'] ?? obj['addr']));
        }
        if (kind === 'soa' || 'soa' in obj) {
            if ('dims' in obj && 'base' in obj) {
                return new TySOA(
                    obj['dims'] as (number | null)[],
                    parseTy(obj['base']),
                );
            }
            const arr = obj['soa'] as unknown[];
            return new TySOA(
                new TyStruct(String(arr[arr.length - 1])),
                arr.slice(0, -1).map(d => d === null ? null : Number(d)),
            );
        }
        if (kind === 'buffer' || 'buffer' in obj) {
            if ('dims' in obj && 'base' in obj) {
                return new TyBuffer(obj['dims'] as (number | null)[], parseTy(obj['base']));
            }
            const arr = obj['buffer'] as unknown[];
            return new TyBuffer(
                arr.slice(0, -1).map(d => d === null ? null : Number(d)),
                new TyStruct(String(arr[arr.length - 1])),
            );
        }
    }

    throw new Error(`Unrecognized type description: ${JSON.stringify(value)}`);
}

export function parseTyOrScalar(value: string | TyNode | Scalar): TyNode {
    if (value instanceof TyScalar || value instanceof TyStruct
        || value instanceof TyMemref || value instanceof TyBuffer
        || value instanceof TySOA || value instanceof TyPtr) {
        return value;
    }
    if (typeof value === 'string') return parseTy(value);
    return new TyScalar(value);
}

export function tyByteSize(node: TyNode): number {
    if (node instanceof TyScalar) return byteSize(node.name);
    if (node instanceof TyStruct) {
        return lookupStruct(node.name).fields.reduce((a, f) => a + f.size, 0);
    }
    if (node instanceof TyMemref) {
        let n = 1;
        for (const d of node.dimensions) {
            if (d === null) throw new Error('dynamic memref byteSize');
            n *= d;
        }
        return n * tyByteSize(node.base);
    }
    if (node instanceof TyBuffer) {
        let n = 1;
        for (const d of node.dimensions) {
            if (d === null) throw new Error('dynamic buffer byteSize');
            n *= d;
        }
        return n * tyByteSize(node.base);
    }
    if (node instanceof TyPtr) return 8;
    if (node instanceof TySOA) {
        let n = 1;
        for (const d of node.n_elements) {
            if (d === null) throw new Error('dynamic SOA byteSize');
            n *= d;
        }
        return n * tyByteSize(node.base);
    }
    throw new Error(`byteSize not supported for ${node.$type}`);
}

// ── Operator parsing ──────────────────────────────────────────────────────

export function parseOperator(ope: string | Operator): Operator {
    if (typeof ope !== 'string') return ope;
    const found = (Object.values(Operator) as string[]).find(v => v === ope);
    if (found === undefined) throw new Error(`Unknown binary operator: ${ope}`);
    return found as Operator;
}

export function parseUnaryOperator(ope: string | UnaryOperator): UnaryOperator {
    if (typeof ope !== 'string') return ope;
    const found = (Object.values(UnaryOperator) as string[]).find(v => v === ope);
    if (found === undefined) throw new Error(`Unknown unary operator: ${ope}`);
    return found as UnaryOperator;
}

export function parseMathOperator(ope: string | MathOperator): MathOperator {
    if (typeof ope !== 'string') return ope;
    const found = (Object.values(MathOperator) as string[]).find(v => v === ope);
    if (found === undefined) throw new Error(`Unknown math operator: ${ope}`);
    return found as MathOperator;
}

// ── DSL ───────────────────────────────────────────────────────────────────

export type FieldSpec = FieldType | readonly [string, string | TyNode, number, number];
export type FunctionArg = readonly [string, TyNode];
export type VarIndex = number | string | VarOp;
export type AllocSize = number | VarOp;

function parseField(field: FieldSpec): FieldType {
    if (field instanceof FieldType) return field;
    const [name, ty, offset, size] = field;
    return new FieldType(name, parseTyOrScalar(ty), offset, size);
}

function parseArg(arg: readonly [string, string | TyNode]): FunctionArg {
    return [arg[0], parseTyOrScalar(arg[1])];
}

export function Module(body: readonly ModuleStatement[] = []): ModuleJsonOp {
    return new ModuleJsonOp(body);
}

export function DefineStruct(
    name: string,
    size: number,
    fields: readonly FieldSpec[],
): DefineStructOp {
    const parsed = fields.map(parseField);
    registerStruct(name, size, parsed);
    return new DefineStructOp(name, size, parsed);
}

export function DefineFunction(
    name: string,
    args: readonly (readonly [string, string | TyNode])[] = [],
    returnTypes: readonly (string | TyNode)[] = [],
): DefineFunctionOp {
    return new DefineFunctionOp(
        name,
        args.map(parseArg),
        returnTypes.map(t => parseTyOrScalar(t)),
    );
}

export function Function(
    name: string,
    args: readonly (readonly [string, string | TyNode])[] = [],
    body: readonly BaseValue[] = [],
): FunctionOp {
    return new FunctionOp(name, args.map(parseArg), body);
}

export function Var(
    name: string,
    indices: readonly VarIndex[] = [],
    type?: string | TyNode,
): VarOp {
    return new VarOp(
        name,
        indices,
        type === undefined ? undefined : parseTyOrScalar(type),
    );
}

export function Const(val: number, type: string | Scalar = Scalar.i64): ConstOp {
    return new ConstOp(val, parseScalar(type));
}

export function Binary(ope: string | Operator, lhs: BaseValue, rhs: BaseValue): BinaryOp {
    return new BinaryOp(lhs, rhs, parseOperator(ope));
}

export function Unary(ope: string | UnaryOperator, value: BaseValue): UnaryOp {
    return new UnaryOp(parseUnaryOperator(ope), value);
}

export function Math(ope: string | MathOperator, value: BaseValue): MathOp {
    return new MathOp(parseMathOperator(ope), value);
}

export function Set(var_: VarOp, val: SetValue): SetOp {
    return new SetOp(var_, val);
}

export function While(cond: BaseValue, thenBlock: readonly BaseValue[]): WhileOp {
    return new WhileOp(cond, thenBlock);
}

export function Cond(
    cond: BaseValue,
    thenBlock: readonly BaseValue[],
    elseBlock?: readonly BaseValue[],
): CondOp {
    return new CondOp(cond, thenBlock, elseBlock);
}

export function Call(name: string, args: readonly BaseValue[] = []): CallOp {
    return new CallOp(name, args);
}

export function Print(value: BaseValue): PrintOp {
    return new PrintOp(value);
}

export function Alloc(
    name: string,
    type: string | TyNode,
    size: readonly AllocSize[] = [],
): AllocOp {
    return new AllocOp(name, parseTyOrScalar(type), size);
}

export function Alloca(
    name: string,
    type: string | TyNode,
    size: readonly AllocSize[] = [],
): AllocaOp {
    return new AllocaOp(name, parseTyOrScalar(type), size);
}

/** Render a module AST to the JSON string consumed by jsonMLIR. */
export function generateJson(module: ModuleJsonOp): string {
    return JSON.stringify(module.toJSON(), null, 2) + '\n';
}

// Re-export generated schema types for convenience.
export {
    AllocOp,
    AllocaOp,
    BinaryOp,
    CallOp,
    CondOp,
    ConstOp,
    DefineFunctionOp,
    DefineStructOp,
    FieldType,
    FunctionOp,
    MathOp,
    MathOperator,
    ModuleJsonOp,
    Operator,
    PrintOp,
    Scalar,
    SetOp,
    TyBuffer,
    TyMemref,
    TyPtr,
    TySOA,
    TyScalar,
    TyStruct,
    UnaryOp,
    UnaryOperator,
    VarOp,
    WhileOp,
    JSONMLIR_AST_VERSION,
    type BaseValue,
    type ModuleStatement,
    type SetValue,
    type TyNode,
} from './generated/index.js';
