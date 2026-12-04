import { ZodError } from 'zod';

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'NotFound',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
    demoOnly: true
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: 'ValidationError',
      message: 'Request validation failed',
      issues: err.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message
      })),
      demoOnly: true
    });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: 'RequestError',
      message: err.message,
      details: err.details,
      demoOnly: true
    });
  }

  const status = err.status || 500;
  return res.status(status).json({
    error: 'InternalServerError',
    message: status === 500 ? 'Unexpected server error' : err.message,
    demoOnly: true
  });
}
