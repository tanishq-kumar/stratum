set shell := ["bash", "-euo", "pipefail", "-c"]

export PATH := env_var("HOME") + "/.blood/bin:" + env_var("PATH")

# Extra flags for release builds, e.g. just blood_flags="--target aarch64-apple-darwin" build-cli
blood_flags := ""

lib_dir := "packages/python/stratum/_lib"
lib_name := if os() == "macos" { "libstratum.dylib" } else if os() == "windows" { "stratum.dll" } else { "libstratum.so" }

# List available recipes
default:
    @just --list

# Verify local toolchain
doctor:
    @echo "Blood:  $(blood --version)"
    @echo "Clang:  $(clang --version | head -n 1)"
    @echo "uv:     $(uv --version)"
    @echo "Python: $(uv run python --version 2>/dev/null || python3 --version)"
    @echo "gh:     $(gh --version | head -n 1)"

# Sync Python dev environment
setup:
    uv sync --dev

# Type-check Blood workspace
check-blood:
    blood check

# Build Blood core into a native C-ABI shared library + C11 header
build:
    mkdir -p {{lib_dir}}
    blood build stratum_core --emit cdylib --emit-header {{lib_dir}}/stratum.h -o {{lib_dir}}/{{lib_name}}

# Build optimized release shared library (--opt 3)
build-release:
    mkdir -p {{lib_dir}}
    blood build stratum_core --opt 3 {{blood_flags}} --emit cdylib --emit-header {{lib_dir}}/stratum.h -o {{lib_dir}}/{{lib_name}}

# Build native pure-Blood stratum CLI binary (--opt 3)
build-cli:
    mkdir -p build/bin
    blood build stratum_cli.main --opt 3 {{blood_flags}} -o build/bin/stratum

# Build ultra-optimized Blood WASM binaries (--opt z for size, --opt 3 for peak speed)
build-wasm:
    #!/usr/bin/env bash
    set -euo pipefail
    WASM_LD="${BLOOD_WASM_LD:-$(command -v wasm-ld || find "$HOME/.rustup" -name wasm-ld 2>/dev/null | head -n 1)}"
    if [[ -z "$WASM_LD" ]]; then
      echo "error: wasm-ld not found (install lld or set BLOOD_WASM_LD)" >&2
      exit 1
    fi
    mkdir -p packages/js/wasm
    BLOOD_WASM_LD="$WASM_LD" blood build stratum_core --target wasm32-unknown-unknown --emit cdylib --opt z --lto full -o packages/js/wasm/stratum.wasm
    BLOOD_WASM_LD="$WASM_LD" blood build stratum_core --target wasm32-unknown-unknown --emit cdylib --opt 3 --lto full -o packages/js/wasm/stratum.fast.wasm
    ls -lh packages/js/wasm/stratum*.wasm

# Run JS/TS WASM test suite (Node / Bun)
test-js: build-wasm
    node --test packages/js/test/*.test.mjs

# Run native CLI + JS/WASM benchmark comparison
bench-wasm: build-cli build-wasm
    node benchmarks/bench_js_wasm.mjs

# Race Stratum against layerd (Rust), elkjs and dagre. Needs ../layerd, cargo and npm.
bench-native: build-wasm
    npm ci --prefix benchmarks/native/js
    mkdir -p build/native
    blood build stratum_race.main --opt 3 -o build/native/stratum_race
    CARGO_TARGET_DIR=$PWD/build/layerd-target cargo build --release --manifest-path benchmarks/native/layerd/Cargo.toml
    python3 benchmarks/native/run.py

# Run side-by-side layout quality + speed Pareto benchmark (overlaps, crossings, area, ms)
bench-quality: build-release
    uv run python benchmarks/bench_quality.py

# Run Blood unit and property-based tests
test-blood:
    blood test

# Run Python test suite
test-python: build
    uv run pytest

# Build a wheel, tag it for a platform if one is given, and use it from a clean environment
test-wheel platform="":
    rm -rf dist
    uv build --wheel --out-dir dist
    if [[ -n "{{platform}}" ]]; then uvx --from wheel wheel tags --remove --platform-tag "{{platform}}" dist/*.whl; fi
    uv run --isolated --no-project --with dist/*.whl python -I -c 'import stratum; r = stratum.layout([{"id": "a", "width": 9, "height": 9}, {"id": "b", "width": 9, "height": 9}], [{"source": "a", "target": "b"}]); assert len(r["nodes"]) == 2; print("wheel ok:", stratum.__file__)'

# Run all tests (Blood + Python)
test: test-blood test-python

# Run linters (Blood + Ruff)
lint:
    blood lint
    uv run ruff check packages/python

# Format Python code
fmt:
    uv run ruff format packages/python

# Verify Python formatting
fmt-check:
    uv run ruff format --check packages/python

# Run static type checks on Python bindings
typecheck:
    uv run mypy packages/python/stratum

# Run Blood microbenchmarks
bench-blood:
    blood bench

# Run Python benchmarks
bench-python: build-release
    uv run pytest --benchmark-only

# Run head-to-head Stratum vs py-layerd benchmark (wall-time & peak RSS)
bench-compare: build-release
    uv run python benchmarks/compare_layerd.py

# Run full layerd-style benchmark suite (synthetic, large-models, 100k + SVG charts)
bench-suite: build-release
    uv run python benchmarks/suite.py

# Full CI verification
ci: fmt-check lint typecheck build test
