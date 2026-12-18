// Placeholder for npm scripts whose real implementation lands in a later build-plan task.
// Fails loudly so nobody mistakes a stub for a passing run.
const [script, task] = process.argv.slice(2);
console.error(
  `npm run ${script} is not implemented yet; it arrives in ${task} (docs/08-build-plan.md).`,
);
process.exit(1);
