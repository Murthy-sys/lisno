# Execution deadlines by bucketing priority

Main Lines already carry a basket closure priority, and Procurement resolves it by stable Main Line ID. Procurement progress review rounds have their own due dates. Add a separate deadline for completing each selected Main Line in Project Execution.

In Configuration, show the working-day targets alongside the priority choices. P1 is less than 2 working days, P2 less than 4, and P3 less than 7. Snapshot the assigned priority, start and original deadline against the project item when its clock starts. Later shared Configuration changes apply to future deadlines. Use backend time and the project timezone. Show the priority, due date and completion or overdue state on the execution item. Allow late completion and retain the actual completion timestamp. Procurement review ordering and project-level physical inspections continue to use their existing rules.

Proposed starting rule for approval is entry into Project Execution for already selected items, or the time the item joins Execution if added later. Proposed calendar is Monday through Friday, excluding weekends, with a strict cutoff at the configured number of working days. Completion exactly at the cutoff counts as late. Use an existing project holiday calendar if available and confirm any separate holiday policy before introducing one. Preserve historical completion records and avoid assigning retroactive deadlines to completed items.

Verify all three priorities, working-day and timezone boundaries, completion before and at the cutoff, late additions, duplicate transitions, and isolation between projects. Confirm that a Configuration priority change preserves existing deadlines. The scope covers deadline calculation and status in Execution.
