/** Something the person can put right in a form. Its message is shown next to the form. */
export class FormProblem extends Error {}

/** Runs a form's action. Returns what to put right, or null once it is saved. */
export async function formProblem(run: () => Promise<void>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof FormProblem) return error.message;
    throw error;
  }
}
