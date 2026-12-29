// Thin entry point: Node strips types from main.ts on every start, so the
// real program lives in run.mjs and is loaded without that transform.
import "./run.mjs";
