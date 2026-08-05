// A throw-based module. The codemod should migrate these to functions
// that return a neverthrow Result instead of throwing.
export function parseJson(json: string): { id: number } {
  const value = JSON.parse(json);
  if (typeof value.id !== "number") {
    throw new Error("id must be a number");
  }
  return value;
}

export const fetchUser = (id: string) => {
  if (!id) throw new Error("missing id");
  return { id };
};
