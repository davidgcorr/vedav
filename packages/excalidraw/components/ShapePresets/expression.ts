type Expression = (x: number) => number;

const functions: Record<string, (value: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  floor: Math.floor,
  ceil: Math.ceil,
};

/** A small arithmetic parser: user formulas never execute JavaScript. */
export const compilePlotExpression = (source: string): Expression => {
  const input = source
    .trim()
    .replace(/^y\s*=/i, "")
    .replace(/π/g, "pi")
    .replace(/\*\*/g, "^");
  const tokens =
    input.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z]+|[()+\-*/^]/gi) ??
    [];
  if (
    !tokens.length ||
    tokens.length > 200 ||
    tokens.join("") !== input.replace(/\s/g, "")
  ) {
    throw new Error("Use an expression such as sin(x), x^2, or 2x + 1.");
  }
  let position = 0;
  let depth = 0;
  const take = (value: string) =>
    tokens[position] === value && (++position, true);
  const expect = (value: string) => {
    if (!take(value)) {
      throw new Error(`Expected ${value}.`);
    }
  };
  const atom = (): Expression => {
    if (++depth > 40) {
      throw new Error("The expression is too deeply nested.");
    }
    let result: Expression;
    if (take("(")) {
      result = sum();
      expect(")");
    } else {
      const token = tokens[position++];
      const name = token?.toLowerCase();
      if (name === "x") {
        result = (x) => x;
      } else if (name === "pi" || name === "e") {
        result = () => (name === "pi" ? Math.PI : Math.E);
      } else if (name && Object.hasOwn(functions, name)) {
        expect("(");
        const argument = sum();
        expect(")");
        result = (x) => functions[name](argument(x));
      } else if (token && Number.isFinite(Number(token))) {
        result = () => Number(token);
      } else {
        throw new Error(`Unknown value: ${token ?? "end of expression"}.`);
      }
    }
    depth--;
    return result;
  };
  const power = (): Expression => {
    const base = atom();
    if (take("^")) {
      const exponent = unary();
      return (x) => base(x) ** exponent(x);
    }
    return base;
  };
  const unary = (): Expression => {
    if (take("+")) {
      return unary();
    }
    if (take("-")) {
      const operand = unary();
      return (x) => -operand(x);
    }
    return power();
  };
  const product = (): Expression => {
    let left = unary();
    while (position < tokens.length) {
      const divide = take("/");
      if (
        !divide &&
        !take("*") &&
        !/^(?:[a-z]|\d|\.|\()/i.test(tokens[position] ?? "")
      ) {
        break;
      }
      const a = left;
      const b = unary();
      left = divide ? (x) => a(x) / b(x) : (x) => a(x) * b(x);
    }
    return left;
  };
  const sum = (): Expression => {
    let left = product();
    while (tokens[position] === "+" || tokens[position] === "-") {
      const minus = tokens[position++] === "-";
      const a = left;
      const b = product();
      left = minus ? (x) => a(x) - b(x) : (x) => a(x) + b(x);
    }
    return left;
  };
  const result = sum();
  if (position !== tokens.length) {
    throw new Error("Check the expression's parentheses and operators.");
  }
  return result;
};
