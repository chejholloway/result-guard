import type { Result, ResultAsync } from "neverthrow";
import { guard, type MapError } from "./guard.ts";
import type { DefaultGuardError } from "./default-error.ts";

/**
 * Class method decorator that wraps methods with `guard()` for error handling.
 *
 * This is thin sugar over `guard()` for codebases that are already class-based.
 * It uses the TC39 stage-3 decorator shape (TypeScript 5+, `"experimentalDecorators": false`)
 * rather than the legacy decorator API, since that's the form that's actually shipping
 * going forward.
 *
 * @example
 * ```ts
 * import { ResultGuard } from "@chejholloway/result-guard";
 *
 * class UserService {
 *   @ResultGuard()
 *   static async byId(id: string) {
 *     if (!id) throw new Error("missing id");
 *     return { id };
 *   }
 * }
 *
 * const result = await UserService.byId("123");
 * // result is ResultAsync<{ id: string }, DefaultGuardError>
 * ```
 *
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A decorator factory function.
 *
 * @remarks
 * Note what this does NOT do: it does not change the method's declared return type as seen
 * by other tooling ahead of compilation, and it will not retroactively make a mis-typed method
 * safe. Pair it with an explicit return type annotation (`Result<T, E>` / `Promise<Result<T,E>>`)
 * on the method itself if you want editor-level feedback, not just runtime behavior.
 */
export function ResultGuard<E = DefaultGuardError>(mapError?: MapError<E>) {
  return function <This, Args extends unknown[], Return>(
    target: (this: This, ...args: Args) => Return,
    context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Return>
  ) {
    if (context.kind !== "method") {
      throw new Error("@ResultGuard can only be applied to class methods");
    }

    function replacement(this: This, ...args: Args) {
      const bound = target.bind(this) as (...args: Args) => Return;
      return (guard as any)(bound, mapError)(...args);
    }

    return replacement as unknown as (this: This, ...args: Args) => Return extends Promise<infer T>
      ? ResultAsync<T, E>
      : Result<Return, E>;
  };
}
