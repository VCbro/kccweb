export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const bad = (msg, code = 'bad_request') => new HttpError(400, msg, code);
export const forbidden = (msg = 'Aapko is kaam ki permission nahi hai / Not allowed') => new HttpError(403, msg, 'forbidden');
export const notFound = (msg = 'Nahi mila / Not found') => new HttpError(404, msg, 'not_found');

/** Wrap async route handlers so thrown errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Parse req body/query with a zod schema, or throw 400. */
export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    const first = r.error.issues[0];
    throw bad(`${first.path.join('.') || 'input'}: ${first.message}`, 'validation');
  }
  return r.data;
}
