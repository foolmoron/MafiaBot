import { describe, it } from 'vitest';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin from './oxlint-plugin.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      lang: 'ts',
    },
  },
});

ruleTester.run('no-manual-typeof-object', plugin.rules['no-manual-typeof-object'], {
  valid: [
    'isObj(value);',
    "typeof value === 'string';",
    "typeof value !== 'undefined';",
    "typeof value === 'number';",
    'type Foo = typeof value;',
    'const msg = "typeof value === \'object\'";',
    "// typeof value === 'object'\nconst x = 1;",
    "switch (typeof value) { case 'string': break; case 'number': break; default: break; }",
    "switch (kind) { case 'object': break; default: break; }",
    'typeof value === `object${suffix}`;',
    'typeof value === tag`object`;',
  ],
  invalid: [
    {
      code: "typeof value === 'object';",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "typeof value !== 'object';",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "typeof value == 'object';",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "typeof value != 'object';",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "'object' === typeof value;",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "'object' !== typeof value;",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: 'typeof value === `object`;',
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "typeof foo.bar() === 'object';",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "(typeof value) === ('object');",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "typeof value === ('object' as const);",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "(typeof value as string) === ('object' satisfies string);",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: "switch (typeof value) { case 'object': break; default: break; }",
      errors: [{ messageId: 'useIsObj' }],
    },
    {
      code: 'switch (typeof value) { case `object`: break; }',
      errors: [{ messageId: 'useIsObj' }],
    },
  ],
});

ruleTester.run('no-engine-nondeterminism', plugin.rules['no-engine-nondeterminism'], {
  valid: ['nextRandomInt(5);', 'Math.floor(x);', 'const ts = timestampMs;'],
  invalid: [
    {
      code: 'Math.random();',
      errors: [{ messageId: 'noNondeterminism' }],
    },
    {
      code: 'Date.now();',
      errors: [{ messageId: 'noNondeterminism' }],
    },
  ],
});
