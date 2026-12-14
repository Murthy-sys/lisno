/** Not an email address: retain a unique reservation key without making it deliverable. */
export function deletedUserEmailKey(userId: string): string {
  return `deleted-user:${Buffer.from(userId, "utf8").toString("hex")}`;
}
