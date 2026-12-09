// Default is read-only. Never run against a live target without separate authorization.
import { runInspectionScopeIndexCommand } from "../src/migrations/procurement-inspection-item-scope-index.js";
runInspectionScopeIndexCommand().then(report => {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (report.conflicts.length || report.scopedVisitDuplicates || report.scheduleDuplicates || report.revisionDuplicates || report.slotDuplicates || report.invalidScopes || report.invalidVisits) process.exitCode = 1;
}).catch(() => {
  process.stderr.write("Inspection index transition failed. Keep writers paused and inspect the dry-run report and backup prerequisites.\n");
  process.exitCode = 1;
});
