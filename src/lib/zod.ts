import { z } from "zod";

// Zod probes for `eval` when the first object schema is made. The site's CSP
// blocks it, which is harmless but reported as a violation in the browser.
// Schemas that reach the browser import `z` from here, so this runs first.
z.config({ jitless: true });

export { z };
