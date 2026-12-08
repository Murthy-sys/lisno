# Procurement project screen redesign

## Goal

Match the supplied reference for the project header, three expansion panels, and lifecycle navigation.

## Current screen

`ProcurementProjectPage.tsx` composes the shared PageHeader, project coordination, project details, MaterialSignoffSection, and LifecycleWorkspace. The handover is already collapsible. LifecycleWorkspace supplies three Procurement tabs with existing keyboard navigation and URL state.

## Requirements

- Arrange the back link, project title, actual status, project ID, and purchase-order owner with the hierarchy shown in the reference.
- Style Project Coordination, Project Details & Workflow, and Handover Checklist as consistent full-width expansion panels with leading icons and trailing disclosure indicators.
- Use rounded outlined stage tabs, a solid dark-green selected tab, and existing application icons. Retain full labels, accessible names, keyboard navigation, focus indicators, and attention counts.
- Use the existing typography and green palette. Follow the reference's panel shape and spacing, with restrained borders and flat surfaces.
- Adapt the header and panels for mobile. Keep long tab labels readable through the existing horizontal tab scrolling.
- Keep submitted checklist details, downloads, and acknowledgment controls accessible inside the handover panel.

## Scope and constraints

Presentation changes belong to the Procurement project screen. Scope CSS under its page class so shared Designer and administrator components retain their own styling. Existing APIs, permissions, stored records, financial values, and workflow actions remain authoritative.

## Assumptions and risks

The screenshot supplies the visual direction. Project names, status and owner come from current application data. Long project names and the final tab label need wrapping or scrolling. Shared component styles require particular care to avoid affecting other roles.

## Acceptance and verification

1. Header, three panels, and tabs follow the supplied hierarchy and green styling.
2. Panels expand and collapse by pointer and keyboard, and checklist acknowledgment still works.
3. All three tabs retain navigation and current content.
4. Desktop and mobile have readable labels and no page overflow.
5. Relevant rendered tests, frontend typecheck/build, browser checks, and diff hygiene pass.

## Open decisions

None. Reuse current components and style tokens.
