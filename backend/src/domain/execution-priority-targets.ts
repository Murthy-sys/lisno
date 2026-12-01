export const PRIORITY_WORKING_DAYS = { p1: 2, p2: 4, p3: 7 } as const;
export type ExecutionPriority = keyof typeof PRIORITY_WORKING_DAYS;
