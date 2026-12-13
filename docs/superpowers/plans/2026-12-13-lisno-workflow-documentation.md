# Lisno workflow documentation task plan

[Approved specification](../specs/2026-12-13-lisno-workflow-documentation-design.md). Approved for Mode A. [Workflow manual](../../workflows/index.html) based on the 13 December 2026 working tree at `6a830440`.

## 1. Establish the evidence and chapter structure

Primary owns integration. Capture working-tree status, relevant diffs, revision and inspection date. Inventory existing documentation and the project delivery paths in frontend/src/app/router.tsx, backend/src/app.ts, route operations, services, domain rules, models and representative tests. Record where actual behavior differs from older documents. Define stable chapter anchors, diagram names, source-link conventions and a fictional project shared across examples.

Each chapter must answer who acts, where to start, what must already be true, what changes, who acts next and how to resolve a blocked or returned case. Keep technical references expandable. Distinguish confirmed behavior from unresolved questions.

## 2. Write and illustrate the workflows

After step 1, divide work by chapter. Each owner verifies its transitions and owns the matching SVG files under docs/workflows/images/. Keep source drafts outside the delivered manual unless needed for maintenance.

| Owner | Chapters and evidence | Diagrams |
| --- | --- | --- |
| Primary | Getting started, role matrix, architecture, walkthrough, finance, risk, KPIs, notifications, troubleshooting, glossary and maintenance. Trace service boundaries, financial sources and role restrictions. | Architecture and project lifecycle |
| Estimation and Design | Lead intake, Configuration, costing, OCR, estimate review and revision, assignment, handoff, six Design steps, appointments, furniture, plan review and clocks. Check the Saturday cutoff and sequential start rules against tests. | Estimate decisions and Designer sequence with clocks |
| Delivery | Four PM stages, deadlines versus plans, queries, Procurement, order approvals, vendor schedules, evidence, inspection, client decisions and completion. Verify which tasks can progress independently. | PM stages and Procurement/vendor execution |

Show owners, decision labels and return paths in each relevant diagram. Provide accessible SVG titles and descriptions, nearby text equivalents and full-size links. Cross-check stage names, branches, timing examples and terminology between chapters.

## 3. Assemble the offline manual

Primary owns docs/workflows/index.html, local CSS and JavaScript, shared navigation and the repository README link. After step 1 the shell can proceed alongside chapter writing. Integrate all chapters after step 2. Use local relative assets and directly accessible content without runtime network requests, external fonts or build dependencies.

Provide persistent desktop navigation, mobile chapter navigation, search, anchor links, previous and next controls, keyboard focus, expandable developer references and print styles. Include the inspection date, revision and working-tree caveat. Link verified UI paths, API operations, authorization rules, source files and tests. Preserve existing documentation and application behavior.

## 4. Review and verify

After assembly, trace the fictional project through a successful handover and at least one return or blocker. Compare each diagram against the corresponding chapter and implementation. Check the six required SVGs, local file links, unique anchors, navigation order and referenced API methods. Inspect for sensitive data and unsupported claims.

Open index.html directly with networking disabled. Test search including no results, navigation, keyboard access, mobile and desktop layouts, full-size images and print preview. Inspect console errors, clipping and diagram readability. Run git diff --check and inspect final status. Report exact checks, remaining gaps and temporary artifact paths. No application changes, dependencies, live data actions or deployment.

## Execution ownership

Mode A uses separate chapter owners after the shared outline is fixed. Only primary edits the assembled manual and README. Independent review follows integration, then final verification after corrections. Mode B performs the same work inline. No implementation starts before execution mode selection.
