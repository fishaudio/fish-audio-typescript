# Notes for agents

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) for how to build and test this repository. How the Python, TypeScript and Go SDKs behave the same is in [`docs/dev/`](docs/dev/README.md). Before you change requests, errors, realtime streams, public names, tests, README examples or releases, read the pages of that area.

The files listed in `generated.sha256` (`src/agents/`, `tests/fixtures/agents.json`) are generated from the API specification by `scripts/sdk` in [fishaudio/docs](https://github.com/fishaudio/docs). Do not edit them here: CI compares them with that list. `src/http/`, the HTTP core they call, is written by hand.
