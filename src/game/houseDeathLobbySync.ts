export async function waitForHouseDeathSync(
  finalize: () => Promise<boolean>,
  hasPendingOperations: () => boolean,
): Promise<boolean> {
  let finalized = false;
  try {
    finalized = await finalize();
  } catch {
    return false;
  }
  return finalized && !hasPendingOperations();
}
