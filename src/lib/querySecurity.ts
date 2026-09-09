/** 24-char hex ObjectId shape (legacy Mongo ids on Postgres rows). */
export function validateObjectId(id: string | null | undefined): boolean {
  if (!id || typeof id !== 'string') {
    return false;
  }
  return /^[a-fA-F0-9]{24}$/.test(id);
}
