# Security

## Report a problem

Please report security problems privately with [GitHub's form](https://github.com/tanishq-kumar/stratum/security/advisories/new), not in a public issue. Tell me which version you use and how to reproduce the problem.

Only the latest release gets security fixes.

## Scanner warnings to expect

[blood-scanner](https://github.com/hashgraph-online/blood-scanner) 0.15.2 gives two warnings for this project:

| Warning | Where | Why it is there |
|---|---|---|
| `FFI_SELF` | `packages/ffi/package.blood` | The C library exports `stratum_*` functions, so that Python and C programs can call them. |
| `FFI_SELF` | `packages/wasm/package.blood` | The WebAssembly files export `stratum_*` functions, so that JavaScript can call them. |

`FFI_SELF` means that a package declares native symbols, which Blood's permissions cannot limit. Other languages can only call Stratum through functions like these, so the warnings stay. The layout engine itself, `packages/stratum_core`, declares none.

If you call the C library yourself, the pointers and lengths you pass must be valid. The Python and JavaScript packages take care of this.
