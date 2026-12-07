# Contributing

Follow [the development guide](docs/development.md) to install tools and run the apps. Check [the architecture guide](docs/architecture.md) for feature ownership and [the ADR index](docs/adr/README.md) for prior decisions.

1. Start from the current `main`. Create one branch for the feature using `feat/<NN>-<slug>`, such as `feat/02-catalog`.
2. Push the branch to the project’s GitHub repository and open a draft PR against `main`. Explain the outcome, scope, and acceptance criteria.
3. Before marking the PR ready, run `make check` and the [checks for your change](AGENTS.md#checks-and-documentation-by-change). Record results in the PR and include applicable docs, ADRs, and generated updates.
4. After approval and a successful `result` check, squash-merge the PR, then delete the merged feature branch. See the [CI guide](docs/ci.md) for what the check covers and how to reproduce failures.

For a durable architecture change, add an ADR and its index entry in the same PR. When replacing an earlier decision, link it from the new ADR and update the index. [ADR template](docs/adr/template.md)
