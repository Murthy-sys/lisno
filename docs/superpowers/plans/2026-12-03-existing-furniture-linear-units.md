# Existing furniture linear units

[Approved specification](../specs/2026-12-03-existing-furniture-linear-units-design.md)

1. Trace both Existing Furniture dimension entry paths and their review projections. Agree on the smallest compatible contract for mm, cm, and ft, independent of the general unit catalogue.
2. Backend owner validates linear units for newly submitted dimensions and persists them with the individual item's numeric values. Keep count handling and historical measurement rendering compatible. Align OpenAPI and add coverage for invalid units, mixed-item units, and historical data.
3. Frontend owner uses one labelled linear unit selector for each item's Length, Width, and Height. Preserve the values during editing, display the saved unit in review, and require reselection when editing an item with an invalid historical unit.
4. Integrate and run focused frontend and backend tests, typechecks, and git diff --check. Check the submit drawer at desktop and mobile widths and verify selection, resubmission, and review.

After the contract is agreed, backend and frontend work can run in parallel in their respective directories. The primary agent owns contract alignment and final verification.
