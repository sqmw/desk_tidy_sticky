# Documentation Index

This is the first-read route for people and agents. Read the active documents below before following older implementation records.

## Active

- [Web Writing Flow](ui/2026-09-26-web-writing-flow.md): direct writing, contextual/slash insertion, empty-block reuse, focus/IME and failure protection.

- [Svelte Web Client](architecture/web-client.md): independent document workspace, shared renderer, repository boundary, local persistence/conflict protection and remaining Go integration; [verification](reviews/2026-09-26-web-client.md).

- [In-place Table Editing](reviews/2026-09-26-table-in-place-editing.md): current cell editing/operations, zero-shift geometry evidence, clipboard/IME safeguards and remaining scope.

- [Block / Web Milestone Review](reviews/2026-09-25-block-milestone-review.md): planning review with fixed upstream source evidence, six P1 and two P2 findings; dispositions belong to the original four tasks in TODO.

- [Renderer Library Implementation Review](reviews/2026-09-26-renderer-library.md): Web-first test evidence, package independence, resolved findings and remaining scope.
- [Self-owned Renderer Library](architecture/renderer-library.md): current source map and APIs for the extracted Markdown core, structured table operations, optional Svelte component and independent Web example.
- [Self-owned Renderer / Web First Plan](plans/2026-09-26-self-owned-renderer.md): accepted v3 direction and remaining scope; no third-party editor engine and no desktop-native gate for this slice. The [v2 plan](plans/2026-09-26-shared-block-editor.md) remains historical.
- [Editor Capability Comparison](research/2026-09-26-block-editor-comparison.md): current source baseline vs Notion and AppFlowy-Web, with fixed source versions, ordinary-table/database separation and evidence limits. The [original v1 plan](plans/2026-09-22-block-editor-and-web-server.md) remains historical context.

- [Timetable Schema v2 and Real Demo](plugins/timetable-schema-v2.md): current data contract, actual course demo, source/uncertainty preservation, v1 compatibility and reminder safety.

- [Timetable Week View](ui/2026-09-11-timetable-week-view.md): current timetable visual design, week navigation, course grid, settings/details and regression coverage.

- [Workspace Plugin Integration](plugins/workspace-integration-implementation.md): current Mac in-workspace navigation, draft protection, reusable components and verification boundaries.
- [Workspace Plugin Integration Plan](plugins/workspace-integration-plan.md): design contract and acceptance gates; original planning context retained.
- [Mac Plugin First Implementation](plugins/mac-product-flow.md): existing separate-window implementation, reusable components and historical native acceptance evidence.

- [Installable Timetable v0.1](plugins/timetable-v01.md): current product-integration contract, simulator acceptance and restricted-package safety gate.

- [Plugin Implementation Baseline](plugins/implementation-baseline.md): backend manifest/admission contract, source/test routes and runtime release gates.

- [Plugins, Mobile And Timetable Milestone](plans/2026-09-10-plugins-mobile-timetable.md): confirmed product scope, proposed host/platform boundaries and course JSON acceptance; runtime/distribution choices remain open.
- [Project Decisions](DECISIONS.md): accepted product and architecture choices; task state remains in TODO.

- [Review Remediation Plan](plans/2026-09-10-review-remediation.md): R01–R12 implementation contracts, source routes, ordered batches and regression gates.

- [Project TODO](TODO.md): single source of truth for active work, stage status, and completed-item index.
- [Project STEPS](STEPS.md): macro step sequence and execution position for tasks currently in progress. Task status stays in TODO.
- [2026-09-10 Project Review](reviews/2026-09-10-project-review.md): cross-domain findings, isolated reproductions, source navigation, and remaining verification limits; disposition stays in Project TODO.
- [Current Agent Context](agent-context/current.md): current delivery line, risks, validation commands, and accepted gaps.
- [Notes Storage Safety](architecture/2026-07-15-notes-storage-safety-and-governance.md): storage recovery and component-boundary design.
- [Make Commands](build/make-commands.md): portable local verification and build entry points.

## Product And Operations

- `ui/`: active UI plans and focused interaction records.
- `migration/`: data and compatibility migration notes.
- `releases/`: release mappings and distribution history. Update this only when a release is prepared.
- `sync/`: synchronization constraints and historical environment guidance. Treat environment-specific paths as historical unless confirmed by the environment truth source.

## Historical P3 Records

Historical issue, product, and refactor documents are retained for traceability but are not default reading. See [P3 Index](agent-context/p3-index.md) before opening them.

## Maintenance Rules

1. Keep active documents short, structured, and linked from this file.
2. Record new actionable work in `TODO.md`; do not create an independent task list.
3. Keep project documentation portable. Use paths relative to the repository; machine facts belong in environment-level documentation.
