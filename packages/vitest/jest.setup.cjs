// Jest setup (CommonJS). Registers the same matchers as the Vitest entry so
// the identical test suite runs under Jest. Consumers reference this from
// their Jest config: setupFilesAfterEnv: ["@chejholloway/result-guard-vitest/jest.setup.cjs"]
// `expect` is the global Jest provides in setupFilesAfterEnv; no import needed.
function isResultLike(received) {
  return (
    typeof received === "object" &&
    received !== null &&
    typeof received.isOk === "function" &&
    typeof received.isErr === "function"
  );
}

function describeReceived(received) {
  if (!isResultLike(received)) return `a non-Result value: ${String(received)}`;
  return received.isOk()
    ? `Ok(${JSON.stringify(received.value)})`
    : `Err(${JSON.stringify(received.error)})`;
}

expect.extend({
  toBeOk(received) {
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
  toBeErr(received) {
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
  toMatchOk(received, expected) {
    if (!isResultLike(received) || !received.isOk()) {
      return {
        pass: false,
        message: () =>
          `expected Result to be Ok matching ${JSON.stringify(expected)}, ` +
          `but it was ${describeReceived(received)}`,
      };
    }
    const actualValue = received.value;
    const pass = this.equals(actualValue, expected, [this.utils.iterableEquality]);
    return {
      pass,
      message: () =>
        pass
          ? `expected Ok value not to match ${JSON.stringify(expected)}`
          : `expected Ok value ${JSON.stringify(actualValue)} to match ${JSON.stringify(expected)}`,
    };
  },
  toMatchErr(received, expected) {
    if (!isResultLike(received) || !received.isErr()) {
      return {
        pass: false,
        message: () =>
          `expected Result to be Err matching ${JSON.stringify(expected)}, ` +
          `but it was ${describeReceived(received)}`,
      };
    }
    const actualError = received.error;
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
