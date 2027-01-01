import "server-only";
import { AppError } from "../errors";

/** Turns a service's NOT_FOUND into the 404 page. */
export function orNotFound<T>(load: () => T, notFound: () => never): T {
  try { return load(); }
  catch (e) { if (e instanceof AppError && e.status === 404) notFound(); throw e; }
}
