const EQUALITY_OPERATORS = new Set(['===', '!==', '==', '!=']);

function unwrapParens(node) {
  let current = node;
  while (current && current.type === 'ParenthesizedExpression') {
    current = current.expression;
  }
  return current;
}

function isTypeofExpression(node) {
  const unwrapped = unwrapParens(node);
  return unwrapped?.type === 'UnaryExpression' && unwrapped.operator === 'typeof';
}

function isObjectStringLiteral(node) {
  const unwrapped = unwrapParens(node);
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
              node: switchCase,
              messageId: 'useIsObj',
            });
          }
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
  },
};

export default plugin;
