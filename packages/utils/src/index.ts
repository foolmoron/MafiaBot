/* oxlint-disable mafiabot/no-manual-typeof-object */

declare const brandSymbol: unique symbol;

export type Brand<T, TBrand extends string> = T & { readonly [brandSymbol]: TBrand };

export type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonArray;
export interface JsonObject {
  [key: string]: JsonValue;
}
export type JsonArray = JsonValue[];
export interface JsonRecord {
  [key: string]: JsonPrimitive | readonly JsonPrimitive[];
}

interface TypeMap {
  '': unknown;
  undefined: undefined;
  null: null;
  boolean: boolean;
  number: number;
  bigint: bigint;
  string: string;
  symbol: symbol;
  function: (...args: unknown[]) => unknown;
  object: object | null;
  objectNonNull: object;
  array: unknown[];
}

export function isObj(obj: unknown): obj is object {
  return typeof obj === 'object' && obj !== null;
}

export function hasProp<
  TObj extends object,
  TKey extends PropertyKey,
  TType extends keyof TypeMap = '',
>(
  obj: TObj,
  key: TKey,
  typeConstraint: TType | '' = '',
): obj is Prettify<TObj & Record<TKey, TypeMap[TType]>> {
  if (!(key in obj)) {
    return false;
  }
  if (typeConstraint === '') {
    return true;
  }
  const value: unknown = Reflect.get(obj, key);
  if (typeConstraint === 'undefined') {
    return value === undefined;
  }
  if (typeConstraint === 'null') {
    return value === null;
  }
  if (typeConstraint === 'objectNonNull') {
    return typeof value === 'object' && value !== null;
  }
  if (typeConstraint === 'array') {
    return Array.isArray(value);
  }
  return typeof value === typeConstraint;
}
