/**
 * Small pure decisions from the checkout flow, extracted so they are testable
 * without rendering React.
 */

/**
 * Bus-company lists arrive from /api/shipping/operators. If they arrive (or
 * change) while the customer is already on step 2 (Review) or step 3 (Pay)
 * and an operator is now REQUIRED but none is chosen, the customer must go
 * back to step 1 — otherwise Place order fails validation on fields that
 * only render on step 1 and the customer is stuck on a dead end.
 */
export function shouldReturnToStepOne(input: {
  step: number;
  operatorRequired: boolean;
  operatorChosen: boolean;
}): boolean {
  return (
    (input.step === 2 || input.step === 3) &&
    input.operatorRequired &&
    !input.operatorChosen
  );
}

/**
 * Step-1 fields are the ones that only render on "Your details" (including
 * the bus company + receiver block). When Place order fails validation on
 * any of them the customer must be sent back to step 1 to see the error.
 */
export const STEP_ONE_FIELDS: readonly string[] = [
  "name",
  "email",
  "phone",
  "address",
  "city",
  "operatorId",
  "receiverName",
  "receiverPhone",
];

export function hasStepOneError(errors: Record<string, string>): boolean {
  return STEP_ONE_FIELDS.some((field) => Boolean(errors[field]));
}
