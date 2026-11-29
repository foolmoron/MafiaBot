const EQUALITY_OPERATORS = new Set(['===', '!==', '==', '!=']);
const TS_WRAPPER_TYPES = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'TSNonNullExpression',
]);

function unwrapExpression(node) {
  let current = node;
  while (current && TS_WRAPPER_TYPES.has(current.type)) {
    current = current.expression;
  }
  return current;
}

function isTypeofExpression(node) {
  const unwrapped = unwrapExpression(node);
  return unwrapped?.type === 'UnaryExpression' && unwrapped.operator === 'typeof';
}

function isObjectStringLiteral(node) {
  const unwrapped = unwrapExpression(node);
  if (!unwrapped) {
    return false;
  }
  if (unwrapped.type === 'Literal' && unwrapped.value === 'object') {
    return true;
  }
  if (
    unwrapped.type === 'TemplateLiteral' &&
    unwrapped.expressions.length === 0 &&
    unwrapped.quasis.length === 1 &&
    unwrapped.quasis[0]?.value.cooked === 'object'
  ) {
    return true;
  }
  return false;
}

const noManualTypeofObjectRule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        "Disallow manual `typeof x === 'object'` checks in favor of `isObj()`/`hasProp()` from `@mafiabot/utils`.",
    },
    messages: {
      useIsObj:
        "Use `isObj()`/`hasProp()` from `@mafiabot/utils` instead of manual `typeof ... === 'object'` checks.",
    },
    schema: [],
  },
  create(context) {
    return {
      BinaryExpression(node) {
        if (!EQUALITY_OPERATORS.has(node.operator)) {
          return;
        }
        const isManualTypeofObject =
          (isTypeofExpression(node.left) && isObjectStringLiteral(node.right)) ||
          (isObjectStringLiteral(node.left) && isTypeofExpression(node.right));

        if (isManualTypeofObject) {
          context.report({
            node,
            messageId: 'useIsObj',
          });
        }
      },
      SwitchStatement(node) {
        if (!isTypeofExpression(node.discriminant)) {
          return;
        }
        for (const switchCase of node.cases) {
          if (switchCase.test && isObjectStringLiteral(switchCase.test)) {
            context.report({
              node: switchCase.test,
              messageId: 'useIsObj',
            });
          }
        }
      },
    };
  },
};

const noEngineNondeterminismRule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow direct `Math.random()` and `Date.now()` calls inside `@mafiabot/engine` so transitions remain pure and deterministic.',
    },
    messages: {
      noNondeterminism:
        'Do not call `{{name}}()` directly in `@mafiabot/engine`; inject RNG or timestamps instead.',
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = unwrapExpression(node.callee);
        if (callee?.type !== 'MemberExpression' || callee.computed) {
          return;
        }
        const obj = unwrapExpression(callee.object);
        const prop = callee.property;
        if (obj?.type !== 'Identifier' || prop?.type !== 'Identifier') {
          return;
        }
        if (
          (obj.name === 'Math' && prop.name === 'random') ||
          (obj.name === 'Date' && prop.name === 'now')
        ) {
          context.report({
            node,
            messageId: 'noNondeterminism',
            data: { name: `${obj.name}.${prop.name}` },
          });
        }
      },
    };
  },
};

const plugin = {
  meta: {
    name: 'mafiabot',
  },
  rules: {
    'no-manual-typeof-object': noManualTypeofObjectRule,
    'no-engine-nondeterminism': noEngineNondeterminismRule,
  },
};

export default plugin;
