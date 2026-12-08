// Explicit MONGODB_URI and --database are required; omitted mode is read-only.
import { runMaterialTypeCategoryIndexCommand } from "../src/migrations/material-type-category-index.js";

runMaterialTypeCategoryIndexCommand().then(report => {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (report.indexConflicts.length || report.invalidIds.length || report.scopedDuplicates.length) process.exitCode = 1;
}).catch(() => {
  process.stderr.write("Material type index transition failed. Check arguments, backup and dry-run report; keep writes quiesced until index protection is verified.\n");
  process.exitCode = 1;
});
