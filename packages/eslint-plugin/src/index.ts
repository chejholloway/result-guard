import { noUnhandledResult } from "./rules/no-unhandled-result.ts";
import { noUncheckedResultAccess } from "./rules/no-unchecked-result-access.ts";

const plugin = {
  meta: {
    name: "eslint-plugin-result-guard",
  },
  rules: {
    "no-unhandled-result": noUnhandledResult,
    "no-unchecked-result-access": noUncheckedResultAccess,
  },
};

export default plugin;
