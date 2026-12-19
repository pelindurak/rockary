// Lets plain Node run the site's TypeScript files, which import each other without a ".ts" ending:
//   node --experimental-strip-types --import ./scripts/register-ts.mjs scripts/card-test.mjs ...
import { register } from "node:module";

register("./ts-resolve-hook.mjs", import.meta.url);
