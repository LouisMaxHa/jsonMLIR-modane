/**
 * DSL et helpers pour l'AST jsonMLIR (jamais écrasé par le générateur).
 */
import type {
    AllocOp,
    AllocaOp,
    BinaryOp,
    CallOp,
    CondOp,
    ConstOp,
    DefineFunctionOp,
    DefineStructOp,
    FunctionOp,
    MathOp,
    ModuleJsonOp,
    OperatorOp,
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
    VarOp,
    WhileOp,
} from './generated/schema.js';

export type {
    AllocOp,
    AllocaOp,
    BinaryOp,
    CallOp,
    CondOp,
    ConstOp,
    DefineFunctionOp,
    DefineStructOp,
    FunctionOp,
    MathOp,
    ModuleJsonOp,
    PrintOp,
    SetOp,
    TyBuffer,
    TyMemref,
    TyPtr,
    TyScalar,
    TySOA,
    TyStruct,
    UnaryOp,
    VarOp,
    WhileOp,
    OperatorOp,
    UnaryOperator,
    MathOperator,
    Scalar,
} from './generated/schema.js';

export type BaseValue =
    | BinaryOp
    | CallOp
    | ConstOp
    | CondOp
    | VarOp
    | WhileOp
    | PrintOp
    | SetOp
    | AllocOp
    | AllocaOp
    | MathOp
    | UnaryOp;

export type ModuleStatement = DefineStructOp | DefineFunctionOp | FunctionOp;

export type SetValue = BinaryOp | ConstOp | VarOp | CallOp | UnaryOp;

export type TyNode = TyScalar | TyStruct | TyMemref | TyBuffer | TySOA | TyPtr;

export type FieldSpec = readonly [string, string | TyNode, number, number];

export type FunctionArg = readonly [string, string | TyNode];

export type VarIndex = number | string | VarOp;

export type AllocSize = number | VarOp;

// ── Struct registry (TS-only) ─────────────────────────────────────────────

export type StructDef = {
    name: string;
    size: number;
    fields: readonly FieldSpec[];
};

export const structsRegistry = new Map<string, StructDef>();

export function registerStruct(name: string, size: number, fields: readonly FieldSpec[]): void {
    structsRegistry.set(name, { name, size, fields });
}

// ── Type parsing (legacy + raccourcis) ────────────────────────────────────

export function parseTy(value: unknown): TyNode | string {
    if (typeof value === 'string') {
        return value;
    }
    if (value !== null && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        const kind = obj['type'] as string | undefined;

        if (kind === 'scalar' || (typeof obj['name'] === 'string' && !kind)) {
            return { type: 'scalar', name: String(obj['name']) } as TyScalar;
        }
        if (kind === 'struct' || 'struct' in obj) {
            return { type: 'struct', name: String(obj['name'] ?? obj['struct']) } as TyStruct;
        }
        if (kind === 'memref' || 'memref' in obj) {
            if (Array.isArray(obj['memref'])) {
                const arr = obj['memref'] as unknown[];
                return {
                    type: 'memref',
                    dims: arr.slice(0, -1).map(d => (d === null ? null : Number(d))),
                    base: parseTy(arr[arr.length - 1]),
                } as TyMemref;
            }
            return {
                type: 'memref',
                dims: obj['dims'] as (number | null)[],
                base: parseTy(obj['base']),
            } as TyMemref;
        }
        if (kind === 'ptr' || 'addr' in obj) {
            return { type: 'ptr', base: parseTy(obj['base'] ?? obj['addr']) } as TyPtr;
        }
        if (kind === 'soa' || 'soa' in obj) {
            if (Array.isArray(obj['soa'])) {
                const arr = obj['soa'] as unknown[];
                return {
                    type: 'soa',
                    dims: arr.slice(0, -1).map(d => (d === null ? null : Number(d))),
                    base: String(arr[arr.length - 1]),
                } as TySOA;
            }
            return {
                type: 'soa',
                dims: obj['dims'] as (number | null)[],
                base: String((obj['base'] as TyStruct).name ?? obj['base']),
            } as TySOA;
        }
        if (kind === 'buffer' || 'buffer' in obj) {
            if (Array.isArray(obj['buffer'])) {
                const arr = obj['buffer'] as unknown[];
                return {
                    type: 'buffer',
                    dims: arr.slice(0, -1).map(d => (d === null ? null : Number(d))),
                    base: String(arr[arr.length - 1]),
                } as TyBuffer;
            }
            return {
                type: 'buffer',
                dims: obj['dims'] as (number | null)[],
                base: String((obj['base'] as TyStruct).name ?? obj['base']),
            } as TyBuffer;
        }
    }
    throw new Error(`Unrecognized type: ${JSON.stringify(value)}`);
}

export function parseTyOrScalar(value: string | TyNode): string | TyNode {
    if (typeof value === 'string') {
        return value;
    }
    return value;
}

// ── DSL ───────────────────────────────────────────────────────────────────

function fieldToJson(field: FieldSpec): unknown[] {
    const [name, ty, offset, size] = field;
    return [name, parseTyOrScalar(ty), offset, size];
}

export function Module(body: readonly ModuleStatement[] = []): ModuleJsonOp {
    return { op: 'module', body: [...body] };
}

export function DefineStruct(
    name: string,
    size: number,
    fields: readonly FieldSpec[],
): DefineStructOp {
    registerStruct(name, size, fields);
    return {
        op: 'define struct',
        name,
        size,
        fields: fields.map(fieldToJson) as DefineStructOp['fields'],
    };
}

export function DefineFunction(
    name: string,
    args: readonly FunctionArg[] = [],
    returnTypes: readonly (string | TyNode)[] = [],
): DefineFunctionOp {
    return {
        op: 'define_function',
        name,
        args: args.map(([n, t]) => [n, parseTyOrScalar(t)] as [unknown, unknown]),
        return_types: returnTypes.map(t => parseTyOrScalar(t)) as DefineFunctionOp['return_types'],
    };
}

export function Function(
    name: string,
    args: readonly FunctionArg[] = [],
    body: readonly BaseValue[] = [],
): FunctionOp {
    return {
        op: 'function',
        name,
        args: args.map(([n, t]) => [n, parseTyOrScalar(t)] as [unknown, unknown]),
        body: [...body],
    };
}

export function Var(
    name: string,
    indices: readonly VarIndex[] = [],
    type?: string | TyNode,
): VarOp {
    const node: VarOp = { op: 'var', name };
    if (indices.length > 0) {
        node.indices = [...indices];
    }
    if (type !== undefined) {
        node.type = parseTyOrScalar(type) as VarOp['type'];
    }
    return node;
}

export function Const(val: number, type: Scalar = 'i64'): ConstOp {
    return { op: 'const', val, type };
}

export function Binary(ope: OperatorOp, lhs: BaseValue, rhs: BaseValue): BinaryOp {
    return { op: 'binary', ope, lhs, rhs };
}

export function Unary(ope: UnaryOp['ope'], value: BaseValue): UnaryOp {
    return { op: 'unary', ope, value };
}

export function Math(ope: MathOp['ope'], value: BaseValue): MathOp {
    return { op: 'math', ope, value };
}

export function Set(var_: VarOp, val: SetValue): SetOp {
    return { op: 'set', var: var_, val };
}

export function While(cond: BaseValue, thenBlock: readonly BaseValue[]): WhileOp {
    return { op: 'while', cond, thenBlock: [...thenBlock] };
}

export function Cond(
    cond: BaseValue,
    thenBlock: readonly BaseValue[],
    elseBlock?: readonly BaseValue[],
): CondOp {
    const node: CondOp = { op: 'if', cond, thenBlock: [...thenBlock] };
    if (elseBlock !== undefined) {
        node.elseBlock = [...elseBlock];
    }
    return node;
}

export function Call(name: string, args: readonly BaseValue[] = []): CallOp {
    return { op: 'call', name, args: [...args] };
}

export function Print(value: BaseValue): PrintOp {
    return { op: 'print', value };
}

export function Alloc(
    name: string,
    type: string | TyNode,
    size: readonly AllocSize[] = [],
): AllocOp {
    const node: AllocOp = {
        op: 'alloc',
        name,
        type: parseTyOrScalar(type) as AllocOp['type'],
    };
    if (size.length > 0) {
        node.size = [...size];
    }
    return node;
}

export function Alloca(
    name: string,
    type: string | TyNode,
    size: readonly AllocSize[] = [],
): AllocaOp {
    const node: AllocaOp = {
        op: 'alloca',
        name,
        type: parseTyOrScalar(type) as AllocaOp['type'],
    };
    if (size.length > 0) {
        node.size = [...size];
    }
    return node;
}

/** Render a module AST to the JSON string consumed by jsonMLIR. */
export function generateJson(module: ModuleJsonOp): string {
    return JSON.stringify(module, null, 2) + '\n';
}
