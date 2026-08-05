import { expect } from "vitest";

/**
 * Structural check rather than an `instanceof` check. Avoids false
 * negatives if the consumer's app and this package end up resolving two
 * separate copies of neverthrow (a common problem in monorepos / npm
 * dedupe edge cases), since two different neverthrow instances would
 * fail an `instanceof` check against each other even for equivalent
 * Result objects.
 */
function isResultLike(received: unknown): received is {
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

function describeReceived(received: unknown): string {
  if (!isResultLike(received)) {
    return `a non-Result value: ${String(received)}`;
  }
  return received.isOk()
    ? `Ok(${JSON.stringify((received as any).value)})`
    : `Err(${JSON.stringify((received as any).error)})`;
}

expect.extend({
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
    const pass = this.equals(actualValue, expected, [this.utils.iterableEquality]);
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
    const pass = this.equals(actualError, expected, [this.utils.iterableEquality]);
    return {
      pass,
      message: () =>
        pass
          ? `expected Err value not to match ${JSON.stringify(expected)}`
          : `expected Err value ${JSON.stringify(actualError)} to match ${JSON.stringify(expected)}`,
    };
  },
});

interface ResultMatchers<R = unknown> {
  toBeOk(): R;
  toBeErr(): R;
  toMatchOk(expected: unknown): R;
  toMatchErr(expected: unknown): R;
}

declare module "vitest" {
  interface Assertion<T = any> extends ResultMatchers<T> {}
  interface AsymmetricMatchersContaining extends ResultMatchers {}
}
