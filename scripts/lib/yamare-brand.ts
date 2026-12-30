import { YAMARE } from "@t3tools/shared/yamare";
import { Rolldown } from "vite-plus/pack";

// Keep the upstream translation keys in source. Apply the display name to compiled
// first-party copy after the translation compiler has calculated its message IDs.
export function yamareBrand(): Rolldown.Plugin {
  return {
    name: "yamare:product-name",
    transform: {
      order: "post",
      filter: {
        id: /[\\/](?:apps[\\/](?:web|desktop|server)|packages[\\/](?:client-runtime|shared|contracts))[\\/]src[\\/]/,
        code: /T3 Code/,
      },
      handler(code, id) {
        if (id.includes("node_modules") || !code.includes("T3 Code")) return;
        const text = new Rolldown.RolldownMagicString(code);
        text.replaceAll("T3 Code", YAMARE.name);
        return { code: text.toString(), map: text.generateMap({ hires: true }) };
      },
    },
  };
}
