// Public surface of the notices module: what leaders are told about, until they mark it as read.
// It imports no other domain module, so any of them can send a notice.
export { addNotices } from './repo.ts';
export { noticesRoutes } from './routes.ts';
