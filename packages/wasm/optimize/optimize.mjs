// Makes a WebAssembly file from `blood build --symbols` smaller, without changing what it computes.
// usage: node optimize.mjs <file.wasm> [<smaller.wasm> <export>...]
//
// `smaller.wasm` is the same program without these exports, and without everything that only they use.
import { readFileSync, writeFileSync } from "node:fs";
import binaryen from "binaryen";

const [file, smaller, ...unwanted] = process.argv.slice(2);
const { Features } = binaryen;
const input = readFileSync(file);

// Every failed check, such as an index out of bounds, passes two ids for its place in the source to one
// of these functions. Nothing reads them here, and there are well over a thousand. The checks stay and
// still stop the program, but without the ids.
const traps = ["__blood_trap_bounds_check_id", "__blood_trap_integer_overflow_id", "__blood_trap_assertion_failed_id"];

// A shrink level above 0 saves less than 1 KB more, and makes layouts about 8% slower.
binaryen.setOptimizeLevel(3);
binaryen.setShrinkLevel(0);
binaryen.setDebugInfo(false);

function optimize(output, without) {
  const module = binaryen.readBinary(input);
  module.setFeatures(
    Features.MutableGlobals | Features.SignExt | Features.NontrappingFPToInt | Features.BulkMemory |
      Features.BulkMemoryOpt | Features.SIMD128 | Features.Multivalue,
  );
  for (const name of traps) {
    const trap = module.getFunction(name);
    if (!trap) throw new Error(`${file} has no function ${name}: did Blood rename it?`);
    binaryen.Function(trap).setBody(module.unreachable());
  }
  module.removeExport("__blood_last_trap_ptr");
  for (const name of without) {
    if (!module.getExport(name)) throw new Error(`${file} has no export ${name}`);
    module.removeExport(name);
  }
  module.optimize();
  if (!module.validate()) throw new Error(`${output} is not valid after optimizing`);
  writeFileSync(output, module.emitBinary());
  module.dispose();
}

optimize(file, []);
if (smaller) optimize(smaller, unwanted);
