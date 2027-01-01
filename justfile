set shell := ["bash", "-euo", "pipefail", "-c"]

export PATH := if os() == "windows" { env_var("PATH") } else { env_var("HOME") + "/.blood/bin:" + env_var("PATH") }

lib_dir := "packages/python/stratum/_lib"
lib_name := if os() == "macos" { "libstratum.dylib" } else if os() == "windows" { "stratum.dll" } else { "libstratum.so" }
exe := if os() == "windows" { ".exe" } else { "" }
# Set STRATUM_TARGET to build for another system, for example windows-arm64
target_flag := if env_var_or_default("STRATUM_TARGET", "") == "" { "" } else { "--target " + env_var("STRATUM_TARGET") }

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
    blood build stratum_ffi --emit cdylib --emit-header {{lib_dir}}/stratum.h -o {{lib_dir}}/{{lib_name}}

# Build optimized release shared library (--opt 3). Blood targets newer CPUs unless told otherwise,
# so BLOOD_CPU=generic keeps the library working on every x86-64 and arm64 machine.
build-release:
    mkdir -p {{lib_dir}}
    BLOOD_CPU=generic blood build stratum_ffi --opt 3 {{target_flag}} --emit cdylib --emit-header {{lib_dir}}/stratum.h -o {{lib_dir}}/{{lib_name}}

# Build native pure-Blood stratum CLI binary (--opt 3)
build-cli:
    mkdir -p build/bin
    BLOOD_CPU=generic blood build stratum_cli.main --opt 3 {{target_flag}} -o build/bin/stratum{{exe}}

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
    npm ci --silent --prefix packages/wasm/optimize
    # `--symbols` lets the optimizer find functions by name. It removes the names.
    build="blood build stratum_wasm --target wasm32-unknown-unknown --emit cdylib --lto full --symbols"
    BLOOD_WASM_LD="$WASM_LD" $build --opt z -o packages/js/wasm/stratum.wasm
    BLOOD_WASM_LD="$WASM_LD" $build --opt 3 -o packages/js/wasm/stratum.fast.wasm
    # The layout file is the small one without edge routing.
    node packages/wasm/optimize/optimize.mjs packages/js/wasm/stratum.wasm packages/js/wasm/stratum.layout.wasm stratum_route_fixed &
    node packages/wasm/optimize/optimize.mjs packages/js/wasm/stratum.fast.wasm
    wait $!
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
    BLOOD_CPU=generic blood build stratum_race.main --opt 3 -o build/native/stratum_race
    CARGO_TARGET_DIR=$PWD/build/layerd-target cargo build --release --manifest-path benchmarks/native/layerd/Cargo.toml
    python3 benchmarks/native/run.py

# Run side-by-side layout quality + speed Pareto benchmark (overlaps, crossings, area, ms)
bench-quality: build-release
    npm ci --prefix benchmarks/native/js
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

# Run the Python tests against a built wheel, on every Python version it supports
test-wheel-pythons wheel arch="":
    #!/usr/bin/env bash
    set -euo pipefail
    for version in 3.11 3.12 3.13 3.14; do
      echo "== Python $version"
      uv run --isolated --no-project -p "cpython-$version{{arch}}" --with "{{wheel}}" --with pytest \
        python -c 'import platform, stratum; assert "site-packages" in stratum.__file__; print(platform.platform(), platform.machine())'
      uv run --isolated --no-project -p "cpython-$version{{arch}}" --with "{{wheel}}" --with pytest \
        python -m pytest -q -o pythonpath= -p no:cacheprovider packages/python/tests
    done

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
