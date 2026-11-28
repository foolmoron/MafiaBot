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
    "switch (typeof value) { case 'string': break; case 'number': break; }",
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
      code: "switch (typeof value) { case 'object': break; }",
      errors: [{ messageId: 'useIsObj' }],
    },
  ],
});
