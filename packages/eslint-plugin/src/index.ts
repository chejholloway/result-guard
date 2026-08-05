import { noUnhandledResult } from "./rules/no-unhandled-result";

const plugin = {
  meta: {
    name: "eslint-plugin-result-guard",
  },
  rules: {
    "no-unhandled-result": noUnhandledResult,
  },
};

export default plugin;
