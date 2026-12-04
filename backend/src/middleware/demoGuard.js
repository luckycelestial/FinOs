// Marks all responses as demo-only until Stage 2 authentication & tenant isolation are implemented.

export function demoGuard(req, res, next) {
  res.setHeader('X-FinOS-Environment', 'demo-only');
  res.setHeader('X-FinOS-Auth-Status', 'unauthenticated-demo');
  next();
}
