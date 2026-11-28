/** Interact with the visible in-app dropdown rather than mutating its form value. */
export async function choose(scope, label, value) {
  const input = scope.getByRole('combobox', { name: label, exact: true });
  await input.click();
  await input.locator('..').locator('..').locator(`[role="option"][data-value=${JSON.stringify(value)}]`).click();
}
