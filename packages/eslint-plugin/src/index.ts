import { noUnhandledResult } from "./rules/no-unhandled-result";
import { noUncheckedResultAccess } from "./rules/no-unchecked-result-access";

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
