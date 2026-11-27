import { describe, expect, it } from 'vitest';
import { hasProp, isObj } from './index.js';

describe('isObj', () => {
  it('returns true for non-null objects and arrays', () => {
    expect(isObj({})).toBe(true);
    expect(isObj({ a: 1 })).toBe(true);
    expect(isObj([])).toBe(true);
  });

  it('returns false for null and primitives', () => {
    expect(isObj(null)).toBe(false);
    expect(isObj(undefined)).toBe(false);
    expect(isObj('str')).toBe(false);
    expect(isObj(123)).toBe(false);
    expect(isObj(true)).toBe(false);
  });
});

describe('hasProp', () => {
  it('checks key existence without a type constraint', () => {
    const val: unknown = { a: undefined, b: null, c: 'hi' };
    expect(isObj(val)).toBe(true);
    if (isObj(val)) {
      expect(hasProp(val, 'a')).toBe(true);
      expect(hasProp(val, 'b')).toBe(true);
      expect(hasProp(val, 'missing')).toBe(false);
    }
  });

  it('narrows primitive, null, undefined, objectNonNull, and array constraints', () => {
    const val: unknown = {
      str: 'hello',
      num: 42,
      bool: true,
      undef: undefined,
      nil: null,
      nested: { ok: true },
      arr: [1, 2],
      fn: () => 1,
    };

    if (!isObj(val)) {
      throw new Error('Expected object');
    }

    expect(hasProp(val, 'str', 'string')).toBe(true);
    expect(hasProp(val, 'str', 'number')).toBe(false);
    expect(hasProp(val, 'num', 'number')).toBe(true);
    expect(hasProp(val, 'bool', 'boolean')).toBe(true);
    expect(hasProp(val, 'undef', 'undefined')).toBe(true);
    expect(hasProp(val, 'nil', 'null')).toBe(true);
    expect(hasProp(val, 'nil', 'objectNonNull')).toBe(false);
    expect(hasProp(val, 'nested', 'objectNonNull')).toBe(true);
    expect(hasProp(val, 'arr', 'array')).toBe(true);
    expect(hasProp(val, 'nested', 'array')).toBe(false);
    expect(hasProp(val, 'fn', 'function')).toBe(true);
  });
});
