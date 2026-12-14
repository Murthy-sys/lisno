# Lisno workflow documentation

## Goal

Create a browsable, self-contained reference for people operating and developing Lisno. A reader should be able to follow a project from lead to handover, identify who can take the next action, understand a blocker and locate the code that implements the rule.

## Current evidence

README.md covers setup, access and selected workflows. Existing docs cover specific topics such as estimating, extraction and KPIs. The frontend router exposes distinct Designer, Procurement, Vendor and project execution pages. Backend app.ts registers their API routes under /api/v1. The Design domain defines six steps, including a nested furniture step, and the PM contract defines four stages. These distinctions need to be visible in the guide. Historical plans alone cannot establish current behavior.

## Deliverable and navigation

Provide a standalone static HTML manual under docs/workflows/ with a README entry point, persistent chapter navigation, page anchors, search, previous and next links, mobile navigation and print styling. Use a restrained reference layout inspired by official developer manuals. It must open locally without installing tools or connecting to a server. Include a version note identifying the inspected working tree and date. Separate operator instructions from expandable developer references.

## Coverage

- Getting started, role and access matrix, system architecture and an end-to-end project walkthrough using a fictional project.
- Lead intake, estimation, Configuration inputs, custom costing, approvals, client review, revisions and Designer assignment.
- Designer handoff, sequential steps, appointments, furniture, plan review, overall and stage clocks, Saturday cutoff, pause examples and completion conditions.
- PM handover, mobilization, execution, queries, quality and sign-off. Explain the distinction between estimates, recorded deadlines and stage plans.
- Procurement, order approvals, vendor scheduling, delivery evidence, inspections, client decisions and completion. Show parallel work and return paths where supported.
- Related finance, risk, KPI and notification effects, troubleshooting and a glossary. Describe OCR and other supporting services where they participate.

For each core workflow identify entry point, actor, prerequisites, action, state change, next owner, failure and recovery. Link important rules to actual UI routes, API methods and paths, authorization operations, source files and regression tests where available. Explain differences between roles and distinguish unsupported or unverified paths. Do not invent examples of API fields.

## Workflow images

Include at least six embedded, separately viewable SVG diagrams covering architecture, full lifecycle, estimate review, Designer sequence and clocks, PM stages, and Procurement/vendor execution. Use readable labels, explicit decisions, actor ownership, return arrows, legends where useful, accessible descriptions and nearby text equivalents. Provide full-size viewing on small screens. Use synthetic examples only.

## Boundaries and risks

Assume a repository-wide project delivery guide, with Node.js documentation as a layout reference. No open product decisions. This is documentation only. No app changes, credentials, customer records, production writes, dependencies or deployment. Avoid exhaustive unrelated endpoint listings. Resolve conflicts using current code and tests, and flag unresolved inconsistencies. Prevent outdated diagrams by documenting how to update and validate them.

## Acceptance

Verify workflow transitions against code and representative tests. Check local assets, internal anchors, source references and diagram labels. Exercise search, navigation, keyboard access, narrow and wide screens and print layout. Confirm the manual works offline and that an operator can trace a normal handoff and a blocked or returned case. Report coverage and gaps.
