/**
 * Framework-agnostic matcher definitions. Both Vitest and Jest call
 * `expect.extend(matchers)` with the same `{ pass, message }` shape and
 * provide `this.equals` / `this.utils` on the matcher context, so the
 * exact same implementation is registered under both runners. This is what
 * lets `test/jest.config.cjs` and the Vitest setup run the *same* suite.
 */

export function isResultLike(received: unknown): received is {
  isOk: () => boolean;
  isErr: () => boolean;
} {
  return (
    typeof received === "object" &&
    received !== null &&
    typeof (received as any).isOk === "function" &&
    typeof (received as any).isErr === "function"
  );
}

export function describeReceived(received: unknown): string {
  if (!isResultLike(received)) {
    return `a non-Result value: ${String(received)}`;
  }
  return received.isOk()
    ? `Ok(${JSON.stringify((received as any).value)})`
    : `Err(${JSON.stringify((received as any).error)})`;
}

export const resultMatchers = {
  toBeOk(received: unknown) {
    if (!isResultLike(received)) {
      return {
        pass: false,
        message: () =>
          `expected a neverthrow Result, but received ${describeReceived(received)}. ` +
          `Did you forget to await a ResultAsync before asserting on it?`,
      };
    }
    const pass = received.isOk();
    return {
      pass,
      message: () =>
        pass
          ? `expected Result not to be Ok, but it was ${describeReceived(received)}`
          : `expected Result to be Ok, but it was ${describeReceived(received)}`,
    };
  },

  toBeErr(received: unknown) {
    if (!isResultLike(received)) {
      return {
        pass: false,
        message: () =>
          `expected a neverthrow Result, but received ${describeReceived(received)}. ` +
          `Did you forget to await a ResultAsync before asserting on it?`,
      };
    }
    const pass = received.isErr();
    return {
      pass,
      message: () =>
        pass
          ? `expected Result not to be Err, but it was ${describeReceived(received)}`
          : `expected Result to be Err, but it was ${describeReceived(received)}`,
    };
  },

  toMatchOk(received: unknown, expected: unknown) {
    if (!isResultLike(received) || !received.isOk()) {
      return {
        pass: false,
        message: () =>
          `expected Result to be Ok matching ${JSON.stringify(expected)}, ` +
          `but it was ${describeReceived(received)}`,
      };
    }
    const actualValue = (received as any).value;
    const pass = (this as any).equals(actualValue, expected, [(this as any).utils.iterableEquality]);
    return {
      pass,
      message: () =>
        pass
          ? `expected Ok value not to match ${JSON.stringify(expected)}`
          : `expected Ok value ${JSON.stringify(actualValue)} to match ${JSON.stringify(expected)}`,
    };
  },

  toMatchErr(received: unknown, expected: unknown) {
    if (!isResultLike(received) || !received.isErr()) {
      return {
        pass: false,
        message: () =>
          `expected Result to be Err matching ${JSON.stringify(expected)}, ` +
          `but it was ${describeReceived(received)}`,
      };
    }
    const actualError = (received as any).error;
    const pass = (this as any).equals(actualError, expected, [(this as any).utils.iterableEquality]);
    return {
      pass,
      message: () =>
        pass
          ? `expected Err value not to match ${JSON.stringify(expected)}`
          : `expected Err value ${JSON.stringify(actualError)} to match ${JSON.stringify(expected)}`,
    };
  },
};
