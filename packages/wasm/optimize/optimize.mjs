// Makes a WebAssembly file from `blood build --symbols` smaller, without changing what it computes.
// usage: node optimize.mjs <file.wasm>
import { readFileSync, writeFileSync } from "node:fs";
import binaryen from "binaryen";

const file = process.argv[2];
const { Features } = binaryen;
const module = binaryen.readBinary(readFileSync(file));
module.setFeatures(
  Features.MutableGlobals | Features.SignExt | Features.NontrappingFPToInt | Features.BulkMemory |
    Features.BulkMemoryOpt | Features.SIMD128 | Features.Multivalue,
);

// Every failed check, such as an index out of bounds, passes two ids for its place in the source to one
// of these functions. Nothing reads them here, and there are well over a thousand. The checks stay and
// still stop the program, but without the ids.
const traps = ["__blood_trap_bounds_check_id", "__blood_trap_integer_overflow_id", "__blood_trap_assertion_failed_id"];
for (const name of traps) {
  const trap = module.getFunction(name);
  if (!trap) throw new Error(`${file} has no function ${name}: did Blood rename it?`);
  binaryen.Function(trap).setBody(module.unreachable());
}
module.removeExport("__blood_last_trap_ptr");

// A shrink level above 0 saves less than 1 KB more, and makes layouts about 8% slower.
binaryen.setOptimizeLevel(3);
binaryen.setShrinkLevel(0);
binaryen.setDebugInfo(false);
module.optimize();
if (!module.validate()) throw new Error(`${file} is not valid after optimizing`);
writeFileSync(file, module.emitBinary());
